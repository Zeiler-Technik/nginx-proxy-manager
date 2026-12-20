/**
 * HTTP/3 is opt-in (ENABLE_HTTP3). Hosts with a certificate get QUIC listeners and an
 * Alt-Svc header set with more_set_headers, which, unlike add_header, is not dropped in
 * locations that set their own headers (HSTS, custom locations).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { http3Enabled } from "../lib/http3.js";
import utils from "../lib/utils.js";

const render = (vars) =>
	utils.getRenderEngine().parseAndRender('{% include "_listen.conf" %}', { domain_names: ["a.example"], ...vars });

const active = (text, needle) => text.split("\n").some((l) => l.trim().startsWith(needle));
const commented = (text, needle) => text.split("\n").some((l) => l.trim().startsWith(`#${needle}`));

describe("_listen.conf HTTP/3", () => {
	it("adds QUIC listeners and Alt-Svc for hosts with a certificate when enabled", async () => {
		const out = await render({ certificate: { id: 1 }, ipv6: true, http3: true });
		assert.ok(active(out, "listen 443 quic;"));
		assert.ok(active(out, "listen [::]:443 quic;"));
		assert.ok(active(out, `more_set_headers 'Alt-Svc: h3=":443"; ma=86400';`));
		assert.ok(!out.includes("reuseport"), "reuseport belongs to the default server only");
	});

	it("keeps the lines commented when disabled, so the prepare script can switch them", async () => {
		const out = await render({ certificate: { id: 1 }, ipv6: true, http3: false });
		assert.ok(commented(out, "listen 443 quic;"));
		assert.ok(commented(out, "listen [::]:443 quic;"));
		assert.ok(commented(out, "more_set_headers 'Alt-Svc:"));
		assert.ok(!active(out, "listen 443 quic"));
	});

	it("respects disabled IPv6", async () => {
		const out = await render({ certificate: { id: 1 }, ipv6: false, http3: true });
		assert.ok(active(out, "listen 443 quic;"));
		assert.ok(commented(out, "listen [::]:443 quic;"));
	});

	it("adds nothing to hosts without a certificate", async () => {
		const out = await render({ certificate: null, ipv6: true, http3: true });
		assert.ok(!out.includes("quic"));
		assert.ok(!out.includes("Alt-Svc"));
	});
});

describe("ENABLE_HTTP3", () => {
	it("is off unless explicitly enabled", () => {
		assert.equal(http3Enabled({}), false);
		for (const v of ["true", "1", "yes", "ON"]) {
			assert.equal(http3Enabled({ ENABLE_HTTP3: v }), true, v);
		}
		for (const v of ["false", "0", "no", ""]) {
			assert.equal(http3Enabled({ ENABLE_HTTP3: v }), false, v);
		}
	});
});
