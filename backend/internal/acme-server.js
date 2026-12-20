import fs from "node:fs";
import https from "node:https";
import _ from "lodash";
import {
	ACME_SERVER_CA_DIR,
	caBundlePath,
	deleteBlockedReason,
	directoryUrlError,
	normaliseCaBundle,
	parseCaBundle,
	publicServer,
} from "../lib/acme-server-helpers.js";
import errs from "../lib/error.js";
import { global as logger } from "../logger.js";
import acmeServerModel from "../models/acme_server.js";
import certificateModel from "../models/certificate.js";
import internalAuditLog from "./audit-log.js";

const TEST_TIMEOUT_MS = 10000;
const MAX_DIRECTORY_BYTES = 256 * 1024;
// RFC 8555 section 6.1: ACME clients must send a User-Agent header
const USER_AGENT = `nginx-proxy-manager/${process.env.NPM_BUILD_VERSION || "dev"}`;

/**
 * Validates and normalises the writable fields of a payload. Mutates and returns it.
 *
 * @param   {Object}  data
 * @returns {Object}
 */
const cleanPayload = (data) => {
	const out = {};
	if (typeof data.name !== "undefined") {
		const name = `${data.name}`.trim();
		if (!name) {
			throw new errs.ValidationError("Name is required");
		}
		out.name = name;
	}
	if (typeof data.directory_url !== "undefined") {
		const err = directoryUrlError(data.directory_url);
		if (err) {
			throw new errs.ValidationError(err);
		}
		out.directory_url = data.directory_url.trim();
	}
	if (typeof data.eab_kid !== "undefined") {
		out.eab_kid = data.eab_kid ? `${data.eab_kid}`.trim() || null : null;
	}
	if (typeof data.eab_hmac_key !== "undefined") {
		out.eab_hmac_key = data.eab_hmac_key ? `${data.eab_hmac_key}`.trim() || null : null;
	}
	if (typeof data.ca_bundle !== "undefined") {
		if (data.ca_bundle && `${data.ca_bundle}`.trim()) {
			const { error } = parseCaBundle(data.ca_bundle);
			if (error) {
				throw new errs.ValidationError(error);
			}
			out.ca_bundle = normaliseCaBundle(data.ca_bundle);
		} else {
			out.ca_bundle = null;
		}
	}
	return out;
};

/**
 * Audit meta never contains the HMAC key.
 *
 * @param   {Object}  row
 * @returns {Object}
 */
const auditMeta = (row) => _.omit(publicServer(row), ["certificate_count"]);

const internalAcmeServer = {
	/**
	 * Writes (or removes) the CA bundle file certbot is pointed to via REQUESTS_CA_BUNDLE.
	 * Never throws: the file is rewritten before every certbot run anyway.
	 *
	 * @param   {Object}  row
	 */
	writeCaBundle: (row) => {
		const path = caBundlePath(row.id);
		try {
			if (row.ca_bundle && !row.is_deleted) {
				fs.mkdirSync(ACME_SERVER_CA_DIR, { recursive: true });
				fs.writeFileSync(path, `${row.ca_bundle.trim()}\n`, { mode: 0o644 });
			} else if (fs.existsSync(path)) {
				fs.unlinkSync(path);
			}
		} catch (err) {
			logger.warn(`Could not write CA bundle for ACME server #${row.id}: ${err.message}`);
		}
	},

	/**
	 * Counts certificates that reference each server.
	 *
	 * @param   {Access|null}  access      null = count all certificates
	 * @param   {Object|null}  accessData
	 * @returns {Promise<Map<Number, Number>>}
	 */
	countCertificates: async (access, accessData) => {
		const query = certificateModel
			.query()
			.select("id", "meta", "owner_user_id")
			.where("is_deleted", 0)
			.andWhere("provider", "letsencrypt");
		if (access && accessData && accessData.permission_visibility !== "all") {
			query.andWhere("owner_user_id", access.token.getUserId(1));
		}
		const rows = await query;
		const counts = new Map();
		for (const row of rows) {
			const id = Number(row.meta?.acme_server_id);
			if (id) {
				counts.set(id, (counts.get(id) || 0) + 1);
			}
		}
		return counts;
	},

	/**
	 * Internal lookup without access checks, for certbot runs. Includes the HMAC key.
	 *
	 * @param   {Number}   id
	 * @param   {Boolean}  [includeDeleted]  revoking an old certificate still needs its server
	 * @returns {Promise<Object|null>}
	 */
	getForCertbot: async (id, includeDeleted = false) => {
		const query = acmeServerModel.query().where("id", id).first();
		if (!includeDeleted) {
			query.andWhere("is_deleted", 0);
		}
		const row = await query;
		if (!row) {
			return null;
		}
		if (row.ca_bundle) {
			// Make sure the file exists even if /data was restored or the container recreated
			internalAcmeServer.writeCaBundle({ ...row, is_deleted: false });
		}
		return row;
	},

	/**
	 * Throws unless the server exists and is active.
	 *
	 * @param   {Number}  id
	 * @returns {Promise<Object>}
	 */
	assertUsable: async (id) => {
		const row = await acmeServerModel.query().where("id", id).andWhere("is_deleted", 0).first();
		if (!row) {
			throw new errs.ValidationError(`ACME server #${id} does not exist`);
		}
		return row;
	},

	/**
	 * @param   {Access}  access
	 * @returns {Promise<Array>}
	 */
	getAll: async (access) => {
		const accessData = await access.can("acme_servers:list");
		const rows = await acmeServerModel.query().where("is_deleted", 0).orderBy("name", "ASC");
		const counts = await internalAcmeServer.countCertificates(access, accessData);
		return rows.map((row) => publicServer(row, counts.get(row.id) || 0));
	},

	/**
	 * @param   {Access}  access
	 * @param   {Object}  data
	 * @param   {Number}  data.id
	 * @returns {Promise<Object>}
	 */
	get: async (access, data) => {
		const accessData = await access.can("acme_servers:get", data.id);
		const row = await acmeServerModel.query().where("id", data.id).andWhere("is_deleted", 0).first();
		if (!row) {
			throw new errs.ItemNotFoundError(data.id);
		}
		const counts = await internalAcmeServer.countCertificates(access, accessData);
		return publicServer(row, counts.get(row.id) || 0);
	},

	/**
	 * @param   {Access}  access
	 * @param   {Object}  data
	 * @returns {Promise<Object>}
	 */
	create: async (access, data) => {
		await access.can("acme_servers:create", data);
		const payload = cleanPayload(data);
		if (!payload.name || !payload.directory_url) {
			throw new errs.ValidationError("Name and ACME Directory URL are required");
		}
		const row = await acmeServerModel.query().insertAndFetch({ meta: {}, ...payload });
		internalAcmeServer.writeCaBundle(row);

		await internalAuditLog.add(access, {
			action: "created",
			object_type: "acme-server",
			object_id: row.id,
			meta: auditMeta(row),
		});

		return publicServer(row, 0);
	},

	/**
	 * @param   {Access}  access
	 * @param   {Object}  data
	 * @param   {Number}  data.id
	 * @returns {Promise<Object>}
	 */
	update: async (access, data) => {
		await access.can("acme_servers:update", data.id);
		const existing = await acmeServerModel.query().where("id", data.id).andWhere("is_deleted", 0).first();
		if (!existing) {
			throw new errs.ItemNotFoundError(data.id);
		}
		const payload = cleanPayload(_.omit(data, ["id"]));
		const row = Object.keys(payload).length
			? await acmeServerModel.query().patchAndFetchById(existing.id, payload)
			: existing;
		internalAcmeServer.writeCaBundle(row);

		await internalAuditLog.add(access, {
			action: "updated",
			object_type: "acme-server",
			object_id: row.id,
			meta: auditMeta(row),
		});

		const counts = await internalAcmeServer.countCertificates(null, null);
		return publicServer(row, counts.get(row.id) || 0);
	},

	/**
	 * @param   {Access}  access
	 * @param   {Object}  data
	 * @param   {Number}  data.id
	 * @returns {Promise<Boolean>}
	 */
	delete: async (access, data) => {
		await access.can("acme_servers:delete", data.id);
		const row = await acmeServerModel.query().where("id", data.id).andWhere("is_deleted", 0).first();
		if (!row) {
			throw new errs.ItemNotFoundError(data.id);
		}
		const counts = await internalAcmeServer.countCertificates(null, null);
		const blocked = deleteBlockedReason(counts.get(row.id) || 0, row.name);
		if (blocked) {
			throw new errs.ValidationError(blocked);
		}

		await acmeServerModel.query().where("id", row.id).patch({ is_deleted: 1 });
		internalAcmeServer.writeCaBundle({ ...row, is_deleted: true });

		await internalAuditLog.add(access, {
			action: "deleted",
			object_type: "acme-server",
			object_id: row.id,
			meta: auditMeta(row),
		});
		return true;
	},

	/**
	 * Fetches an ACME directory and reports what it offers. Never throws for remote errors.
	 *
	 * @param   {Access}  access
	 * @param   {Object}  data
	 * @param   {String}  data.directory_url
	 * @param   {String}  [data.ca_bundle]
	 * @param   {Number}  [data.id]
	 * @returns {Promise<Object>}
	 */
	test: async (access, data) => {
		await access.can("acme_servers:test", data);
		const urlError = directoryUrlError(data.directory_url);
		if (urlError) {
			throw new errs.ValidationError(urlError);
		}

		let caBundle = data.ca_bundle;
		if ((typeof caBundle === "undefined" || caBundle === null) && data.id) {
			const stored = await acmeServerModel.query().where("id", data.id).andWhere("is_deleted", 0).first();
			caBundle = stored?.ca_bundle || null;
		}
		if (caBundle && `${caBundle}`.trim()) {
			const { error } = parseCaBundle(caBundle);
			if (error) {
				throw new errs.ValidationError(error);
			}
		} else {
			caBundle = null;
		}

		const result = {
			ok: false,
			external_account_required: null,
			endpoints: { newAccount: false, newNonce: false, newOrder: false },
		};

		try {
			const directory = await internalAcmeServer.fetchDirectory(data.directory_url.trim(), caBundle);
			result.endpoints = {
				newAccount: typeof directory.newAccount === "string",
				newNonce: typeof directory.newNonce === "string",
				newOrder: typeof directory.newOrder === "string",
			};
			result.external_account_required =
				typeof directory.meta?.externalAccountRequired === "boolean"
					? directory.meta.externalAccountRequired
					: null;
			result.ok = result.endpoints.newAccount && result.endpoints.newNonce && result.endpoints.newOrder;
			if (!result.ok) {
				result.error = "The URL did not return an ACME directory (newAccount, newNonce or newOrder missing)";
			}
		} catch (err) {
			result.error = err.message;
		}
		return result;
	},

	/**
	 * @param   {String}       url
	 * @param   {String|null}  caBundle  trusted roots, or null for the system store
	 * @returns {Promise<Object>}
	 */
	fetchDirectory: (url, caBundle) => {
		return new Promise((resolve, reject) => {
			const options = {
				timeout: TEST_TIMEOUT_MS,
				headers: { Accept: "application/json", "User-Agent": USER_AGENT },
			};
			if (caBundle) {
				options.ca = caBundle;
			}
			const req = https.get(url, options, (res) => {
				if (res.statusCode !== 200) {
					let errBody = "";
					res.setEncoding("utf8");
					res.on("data", (chunk) => {
						if (errBody.length < 4096) {
							errBody += chunk;
						}
					});
					res.on("end", () => {
						// Only echo the text of real ACME problem documents (RFC 8555 section 6.7),
						// never arbitrary response bodies
						let detail = "";
						const contentType = `${res.headers["content-type"] || ""}`.toLowerCase();
						if (contentType.startsWith("application/problem+json")) {
							try {
								const problem = JSON.parse(errBody);
								if (typeof problem?.detail === "string") {
									detail = `: ${[...problem.detail]
										.map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
										.join("")
										.slice(0, 300)}`;
								}
							} catch {
								// not a valid problem document
							}
						}
						reject(new Error(`The server answered with HTTP ${res.statusCode}${detail}`));
					});
					return;
				}
				let body = "";
				res.setEncoding("utf8");
				res.on("data", (chunk) => {
					body += chunk;
					if (body.length > MAX_DIRECTORY_BYTES) {
						req.destroy(new Error("The response is too large to be an ACME directory"));
					}
				});
				res.on("end", () => {
					try {
						resolve(JSON.parse(body));
					} catch {
						reject(new Error("The response is not JSON"));
					}
				});
			});
			req.on("timeout", () => {
				req.destroy(new Error(`No answer within ${TEST_TIMEOUT_MS / 1000} seconds`));
			});
			req.on("error", (err) => {
				reject(new Error(err.code ? `${err.code}: ${err.message}` : err.message));
			});
		});
	},
};

export default internalAcmeServer;
