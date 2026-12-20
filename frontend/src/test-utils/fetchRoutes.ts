import { vi } from "vitest";

export interface RecordedCall {
	method: string;
	url: string;
	body: any;
}

/**
 * A fetch mock that answers by "METHOD /path" (query string ignored) and
 * records every call with its parsed JSON body.
 */
export function createFetchRoutes(routes: Record<string, unknown>) {
	const calls: RecordedCall[] = [];
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const method = (init?.method || "GET").toUpperCase();
		const url = String(input).split("?")[0];
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ method, url, body });
		const key = `${method} ${url}`;
		if (!(key in routes)) {
			return new Response(JSON.stringify({ error: { code: 404, message: `No mock for ${key}` } }), {
				status: 404,
			});
		}
		const value = routes[key];
		const payload = typeof value === "function" ? value(body) : value;
		return new Response(JSON.stringify(payload), { status: 200 });
	});
	return { fetchMock, calls };
}

export const ztPki = {
	id: 3,
	created_on: "2026-12-20T12:00:00.000Z",
	modified_on: "2026-12-20T12:00:00.000Z",
	name: "ZT-PKI",
	directory_url: "https://certmgr.zeiler/acme/directory",
	eab_kid: "cm_7f3a91c2",
	has_eab_hmac_key: true,
	ca_bundle: "",
	certificate_count: 1,
};
