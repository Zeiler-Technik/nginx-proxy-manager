/**
 * Custom ACME servers: certbot argument building, input validation, delete guard and
 * lifetime-relative renewal scheduling.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	hostCertificateMeta,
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
} from "../lib/acme-server-helpers.js";

const TEST_ROOT = `-----BEGIN CERTIFICATE-----
MIIBhTCCASugAwIBAgIUQQ3IV0vPR7BVgmdBzfC5D4wkz8wwCgYIKoZIzj0EAwIw
FzEVMBMGA1UEAwwMVGVzdCBSb290IENBMCAXDTI2MTIyMDEyNDg0OFoYDzIxMjYx
MTI2MTI0ODQ4WjAXMRUwEwYDVQQDDAxUZXN0IFJvb3QgQ0EwWTATBgcqhkjOPQIB
BggqhkjOPQMBBwNCAATzq296yGVkq42LcAQeBqvNbulS6/QZuwwk24FyX7kOaSlb
HqR7h+CK+jWfNzhfKS5DZarWsfCREMv2Mi6dFqIco1MwUTAdBgNVHQ4EFgQUGQDK
1Gcg/VbJ7fr0GOC1wgVhSiAwHwYDVR0jBBgwFoAUGQDK1Gcg/VbJ7fr0GOC1wgVh
SiAwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjOPQQDAgNIADBFAiEAik1LpOpKtbRY
+CkLGf3WO+IU07/wbi6+/hIYD2Bq2ZYCIGZp0JjoaF1MnaO+kklfQEL3q5ZiPAXH
laG3rSnjhaId
-----END CERTIFICATE-----`;

const server = {
	id: 7,
	name: "Internal PKI",
	directory_url: "https://ca.example.com/acme/directory",
	eab_kid: "kid-123",
	eab_hmac_key: "c2VjcmV0LWhtYWMta2V5",
	ca_bundle: TEST_ROOT,
};

describe("buildAcmeTarget", () => {
	it("leaves Let's Encrypt certificates unchanged without LE_SERVER/LE_STAGING", () => {
		assert.deepEqual(buildAcmeTarget({ server: null, leServer: null, leStaging: false }), { args: [], env: {} });
	});

	it("applies LE_SERVER to Let's Encrypt certificates", () => {
		const t = buildAcmeTarget({ server: null, leServer: "https://le.test/dir", leStaging: true });
		assert.deepEqual(t.args, ["--server", "https://le.test/dir"]);
	});

	it("applies LE_STAGING only without LE_SERVER", () => {
		assert.deepEqual(buildAcmeTarget({ server: null, leServer: null, leStaging: true }).args, ["--staging"]);
	});

	it("uses the custom server and ignores LE_SERVER/LE_STAGING", () => {
		const t = buildAcmeTarget({ server, leServer: "https://le.test/dir", leStaging: true });
		assert.deepEqual(t.args, ["--server", server.directory_url]);
		assert.deepEqual(t.env, { REQUESTS_CA_BUNDLE: caBundlePath(7) });
	});

	it("adds EAB credentials only when asked (certonly)", () => {
		const t = buildAcmeTarget({ server, leServer: null, leStaging: false, includeEab: true });
		assert.deepEqual(t.args, [
			"--server",
			server.directory_url,
			"--eab-kid=kid-123",
			`--eab-hmac-key=${server.eab_hmac_key}`,
		]);
	});

	it("passes EAB values starting with '-' as one argument", () => {
		const dashServer = { ...server, eab_kid: "-kid", eab_hmac_key: "-q0w9e8r7t6y5u4i3o2p1" };
		const t = buildAcmeTarget({ server: dashServer, leServer: null, leStaging: false, includeEab: true });
		assert.ok(t.args.includes("--eab-kid=-kid"));
		assert.ok(t.args.includes("--eab-hmac-key=-q0w9e8r7t6y5u4i3o2p1"));
		assert.ok(!t.args.includes("--eab-hmac-key"), "never as a separate value");
		assert.deepEqual(
			maskCertbotArgs(t.args).filter((a) => a.startsWith("--eab-hmac-key")),
			["--eab-hmac-key=********"],
		);
	});

	it("skips EAB when the key is incomplete and REQUESTS_CA_BUNDLE without a bundle", () => {
		const t = buildAcmeTarget({
			server: { ...server, eab_hmac_key: null, ca_bundle: null },
			leServer: null,
			leStaging: false,
			includeEab: true,
		});
		assert.deepEqual(t.args, ["--server", server.directory_url]);
		assert.deepEqual(t.env, {});
	});
});

describe("secret masking", () => {
	it("masks the HMAC key in logged arguments without touching the original", () => {
		const args = ["certonly", "--eab-kid", "kid-123", "--eab-hmac-key", "topsecret", "--eab-hmac-key=other"];
		const masked = maskCertbotArgs(args);
		assert.deepEqual(masked, [
			"certonly",
			"--eab-kid",
			"kid-123",
			"--eab-hmac-key",
			MASK,
			`--eab-hmac-key=${MASK}`,
		]);
		assert.equal(args[4], "topsecret");
	});

	it("redacts secrets from free text", () => {
		assert.equal(redactSecrets("error with topsecret inside", ["topsecret"]), `error with ${MASK} inside`);
	});

	it("never exposes the HMAC key in the API shape", () => {
		const out = publicServer({ ...server, created_on: "x", modified_on: "y" }, 3);
		assert.equal(out.has_eab_hmac_key, true);
		assert.equal(out.certificate_count, 3);
		assert.equal("eab_hmac_key" in out, false);
		assert.equal(JSON.stringify(out).includes(server.eab_hmac_key), false);
	});
});

describe("validation", () => {
	it("accepts https directory URLs", () => {
		assert.equal(directoryUrlError("https://ca.example.com/acme/directory"), null);
	});

	for (const [label, url] of [
		["empty", ""],
		["http", "http://ca.example.com/acme/directory"],
		["not a url", "ca.example.com"],
		["credentials", "https://user:pw@ca.example.com/acme"],
	]) {
		it(`rejects ${label} directory URLs`, () => {
			assert.notEqual(directoryUrlError(url), null);
		});
	}

	it("accepts a PEM bundle and normalises it", () => {
		const { certificates, error } = parseCaBundle(`junk before\n${TEST_ROOT}\ntrailing`);
		assert.equal(error, null);
		assert.equal(certificates.length, 1);
		assert.match(
			normaliseCaBundle(`x\n${TEST_ROOT}\n${TEST_ROOT}`),
			/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/,
		);
	});

	it("rejects bundles without or with broken certificates", () => {
		assert.notEqual(parseCaBundle("hello").error, null);
		assert.notEqual(parseCaBundle("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----").error, null);
		assert.notEqual(parseCaBundle("").error, null);
	});
});

describe("deleteBlockedReason", () => {
	it("blocks deleting a server still in use", () => {
		assert.match(deleteBlockedReason(1, "PKI"), /still used by 1 certificate\./);
		assert.match(deleteBlockedReason(2, "PKI"), /2 certificates/);
	});

	it("allows deleting an unused server", () => {
		assert.equal(deleteBlockedReason(0, "PKI"), null);
	});
});

describe("shouldRenew", () => {
	const DAY = 86400;
	const now = 1_800_000_000;
	const cert = (lifetimeDays, daysLeft) => ({
		from: now - (lifetimeDays - daysLeft) * DAY,
		to: now + daysLeft * DAY,
	});

	it("90 day certificate: renews at 29 days left, not at 31", () => {
		assert.equal(shouldRenew({ dates: cert(90, 31), now }), false);
		assert.equal(shouldRenew({ dates: cert(90, 29), now }), true);
	});

	it("30 day certificate: renews at 9 days left, not at 11", () => {
		assert.equal(shouldRenew({ dates: cert(30, 11), now }), false);
		assert.equal(shouldRenew({ dates: cert(30, 9), now }), true);
	});

	it("6 day certificate: renews with under 2 days left", () => {
		assert.equal(shouldRenew({ dates: cert(6, 3), now }), false);
		assert.equal(shouldRenew({ dates: cert(6, 1.5), now }), true);
	});

	it("365 day certificate: renews with under ~122 days left", () => {
		assert.equal(shouldRenew({ dates: cert(365, 130), now }), false);
		assert.equal(shouldRenew({ dates: cert(365, 100), now }), true);
	});

	it("falls back to 30 days before expires_on without dates", () => {
		const at = (days) => new Date((now + days * DAY) * 1000).toISOString();
		assert.equal(shouldRenew({ dates: null, expiresOn: at(31), now }), false);
		assert.equal(shouldRenew({ dates: undefined, expiresOn: at(29), now }), true);
		assert.equal(shouldRenew({ dates: { from: 0 }, expiresOn: at(29), now }), true);
	});

	it("does not renew without any expiry information", () => {
		assert.equal(shouldRenew({ dates: null, expiresOn: null, now }), false);
		assert.equal(shouldRenew({ dates: null, expiresOn: "not a date", now }), false);
	});
});

describe("takeAcmeServerId", () => {
	it("takes the server id out of a host payload", () => {
		const data = { meta: { acme_server_id: 4, dns_challenge: true } };
		assert.equal(takeAcmeServerId(data), 4);
		assert.deepEqual(data.meta, { dns_challenge: true });
	});

	it("returns null for Let's Encrypt and invalid values", () => {
		assert.equal(takeAcmeServerId({ meta: {} }), null);
		assert.equal(takeAcmeServerId({}), null);
		const data = { meta: { acme_server_id: null } };
		assert.equal(takeAcmeServerId(data), null);
		assert.deepEqual(data.meta, {});
		assert.equal(takeAcmeServerId({ meta: { acme_server_id: "x" } }), null);
	});
});

describe("hostCertificateMeta", () => {
	it("keeps only the ACME server reference", () => {
		assert.deepEqual(
			hostCertificateMeta({
				acme_server_id: 3,
				dns_provider_credentials: "secret",
				certificate_key: "KEY",
				letsencrypt_certificate: { cn: "x" },
			}),
			{ acme_server_id: 3 },
		);
	});

	it("returns an empty object without a valid server id", () => {
		assert.deepEqual(hostCertificateMeta({ dns_provider_credentials: "secret" }), {});
		assert.deepEqual(hostCertificateMeta({ acme_server_id: "x" }), {});
		assert.deepEqual(hostCertificateMeta(undefined), {});
	});
});
