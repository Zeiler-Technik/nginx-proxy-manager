/**
 * Pure helpers for custom ACME servers and certbot invocation.
 * Kept free of database and filesystem access so they can be unit tested.
 */
import { X509Certificate } from "node:crypto";

const ACME_SERVER_CA_DIR = "/data/acme-servers";
const MASK = "********";
const DAY = 24 * 60 * 60;

/**
 * @param   {String}  url
 * @returns {String|null}  an error message, or null when valid
 */
const directoryUrlError = (url) => {
	if (typeof url !== "string" || !url.trim()) {
		return "ACME Directory URL is required";
	}
	let parsed;
	try {
		parsed = new URL(url.trim());
	} catch {
		return "ACME Directory URL is not a valid URL";
	}
	if (parsed.protocol !== "https:") {
		return "ACME Directory URL must use https://";
	}
	if (parsed.username || parsed.password) {
		return "ACME Directory URL must not contain credentials";
	}
	return null;
};

/**
 * Splits a PEM bundle into its certificates and checks each one parses.
 *
 * @param   {String}  pem
 * @returns {{certificates: X509Certificate[], error: String|null}}
 */
const parseCaBundle = (pem) => {
	if (typeof pem !== "string" || !pem.trim()) {
		return { certificates: [], error: "Trusted Root CA is empty" };
	}
	const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
	if (!blocks.length) {
		return { certificates: [], error: "Trusted Root CA must contain at least one PEM certificate" };
	}
	const certificates = [];
	for (const block of blocks) {
		try {
			certificates.push(new X509Certificate(block));
		} catch {
			return { certificates: [], error: "Trusted Root CA contains a certificate that could not be parsed" };
		}
	}
	return { certificates, error: null };
};

/**
 * Normalises a CA bundle to the parseable certificates only, one per block.
 *
 * @param   {String}  pem
 * @returns {String}
 */
const normaliseCaBundle = (pem) => {
	const { certificates } = parseCaBundle(pem);
	return certificates.map((c) => c.toString().trim()).join("\n");
};

/**
 * @param   {Number}  serverId
 * @returns {String}
 */
const caBundlePath = (serverId) => `${ACME_SERVER_CA_DIR}/server-${serverId}.pem`;

/**
 * Builds the certbot arguments and environment that select the ACME server.
 *
 * @param   {Object}       options
 * @param   {Object|null}  options.server        acme_server row, or null for Let's Encrypt
 * @param   {String|null}  options.leServer      LE_SERVER value
 * @param   {Boolean}      options.leStaging     LE_STAGING value
 * @param   {Boolean}      [options.includeEab]  add EAB credentials (account registration happens on certonly)
 * @returns {{args: String[], env: Object}}
 */
const buildAcmeTarget = ({ server, leServer, leStaging, includeEab = false }) => {
	const args = [];
	const env = {};
	if (server) {
		args.push("--server", server.directory_url);
		if (includeEab && server.eab_kid && server.eab_hmac_key) {
			// "=" form: base64url keys may start with "-", which certbot would read as an option
			args.push(`--eab-kid=${server.eab_kid}`, `--eab-hmac-key=${server.eab_hmac_key}`);
		}
		if (server.ca_bundle) {
			env.REQUESTS_CA_BUNDLE = caBundlePath(server.id);
		}
		return { args, env };
	}
	if (leServer !== null && typeof leServer !== "undefined") {
		args.push("--server", leServer);
	}
	if (leStaging && (leServer === null || typeof leServer === "undefined")) {
		args.push("--staging");
	}
	return { args, env };
};

/**
 * Returns a copy of certbot args safe for logging.
 *
 * @param   {String[]}  args
 * @returns {String[]}
 */
const maskCertbotArgs = (args) => {
	const out = [...args];
	for (let i = 0; i < out.length; i++) {
		if (out[i] === "--eab-hmac-key" && i + 1 < out.length) {
			out[i + 1] = MASK;
		} else if (typeof out[i] === "string" && out[i].startsWith("--eab-hmac-key=")) {
			out[i] = `--eab-hmac-key=${MASK}`;
		}
	}
	return out;
};

/**
 * Removes secret values from an arbitrary string (certbot output, error messages).
 *
 * @param   {String}    text
 * @param   {String[]}  secrets
 * @returns {String}
 */
const redactSecrets = (text, secrets) => {
	let out = `${text ?? ""}`;
	for (const secret of secrets || []) {
		if (secret && secret.length >= 4) {
			out = out.split(secret).join(MASK);
		}
	}
	return out;
};

/**
 * @param   {Number}  certificateCount  certificates still using the server
 * @param   {String}  serverName
 * @returns {String|null}  an error message, or null when the server may be deleted
 */
const deleteBlockedReason = (certificateCount, serverName) => {
	if (certificateCount > 0) {
		return `ACME server "${serverName}" is still used by ${certificateCount} certificate${
			certificateCount === 1 ? "" : "s"
		}. Delete those certificates first.`;
	}
	return null;
};

/**
 * Shape returned over the API. Never includes the HMAC key.
 *
 * @param   {Object}  row
 * @param   {Number}  [certificateCount]
 * @returns {Object}
 */
const publicServer = (row, certificateCount = 0) => ({
	id: row.id,
	created_on: row.created_on,
	modified_on: row.modified_on,
	name: row.name,
	directory_url: row.directory_url,
	eab_kid: row.eab_kid || null,
	has_eab_hmac_key: !!row.eab_hmac_key,
	ca_bundle: row.ca_bundle || null,
	certificate_count: certificateCount,
});

/**
 * Whether a certbot-managed certificate is due for renewal.
 * Renews once less than a third of its lifetime is left, so 90 day certificates renew
 * 30 days before expiry (as before) and short-lived ones in proportion.
 * Without known validity dates, falls back to 30 days before expires_on.
 *
 * @param   {Object}       options
 * @param   {Object}       [options.dates]      {from, to} in unix seconds
 * @param   {String|Date}  [options.expiresOn]  expires_on column
 * @param   {Number}       options.now          unix seconds
 * @returns {Boolean}
 */
const shouldRenew = ({ dates, expiresOn, now }) => {
	const from = Number(dates?.from);
	const to = Number(dates?.to);
	if (Number.isFinite(from) && Number.isFinite(to) && to > from) {
		const lifetime = to - from;
		return to - now < lifetime / 3;
	}
	if (!expiresOn) {
		return false;
	}
	const expires = Math.floor(new Date(expiresOn).getTime() / 1000);
	if (!Number.isFinite(expires)) {
		return false;
	}
	return expires - now < 30 * DAY;
};

/**
 * Removes meta.acme_server_id from a host payload and returns it. The value only selects
 * the ACME server for a certificate requested together with the host ("new"); it is not
 * stored on the host, so a later "new" request can't pick up a stale server.
 *
 * @param   {Object}  data  host payload, modified in place
 * @returns {Number|null}
 */
const takeAcmeServerId = (data) => {
	if (!data?.meta || typeof data.meta !== "object" || !("acme_server_id" in data.meta)) {
		return null;
	}
	const { acme_server_id, ...rest } = data.meta;
	data.meta = rest;
	const id = Number(acme_server_id);
	return Number.isInteger(id) && id > 0 ? id : null;
};

/**
 * Certificate meta as exposed through host API responses: everything is dropped
 * (credentials, keys) except the non-sensitive ACME server reference, so host
 * lists can show which CA issued the certificate.
 *
 * @param   {Object}  meta
 * @returns {Object}
 */
const hostCertificateMeta = (meta) => {
	const id = Number(meta?.acme_server_id);
	return Number.isInteger(id) && id > 0 ? { acme_server_id: id } : {};
};

export {
	hostCertificateMeta,
	ACME_SERVER_CA_DIR,
	buildAcmeTarget,
	caBundlePath,
	deleteBlockedReason,
	directoryUrlError,
	MASK,
	maskCertbotArgs,
	normaliseCaBundle,
	parseCaBundle,
	publicServer,
	redactSecrets,
	shouldRenew,
	takeAcmeServerId,
};
