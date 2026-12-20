import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { Certificate } from "src/api/backend";
import { createFetchRoutes, ztPki } from "src/test-utils/fetchRoutes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CertificateFormatter } from "./CertificateFormatter";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const baseCert = {
	id: 41,
	createdOn: "2026-12-20T14:45:00.000Z",
	modifiedOn: "2026-12-20T14:45:00.000Z",
	ownerUserId: 1,
	provider: "letsencrypt",
	niceName: "monitoring.zeiler-technik.de",
	domainNames: ["monitoring.zeiler-technik.de"],
	expiresOn: "2099-02-18T14:45:01.000Z",
} as unknown as Certificate;

function mount(certificate: Certificate) {
	const { fetchMock, calls } = createFetchRoutes({ "GET /api/nginx/acme-servers": [ztPki] });
	vi.stubGlobal("fetch", fetchMock);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<CertificateFormatter certificate={certificate} />
		</QueryClientProvider>,
	);
	return calls;
}

describe("CertificateFormatter", () => {
	it("shows the ACME server name for certificates from a custom ACME server", async () => {
		mount({ ...baseCert, meta: { acmeServerId: ztPki.id } } as Certificate);
		expect(await screen.findByText("ZT-PKI")).toBeInTheDocument();
		expect(screen.queryByText("Let's Encrypt")).toBeNull();
	});

	it("keeps Let's Encrypt for certificates without an ACME server and does not load servers", async () => {
		const calls = mount({ ...baseCert, meta: {} } as Certificate);
		expect(await screen.findByText("Let's Encrypt")).toBeInTheDocument();
		expect(calls.some((c) => c.url === "/api/nginx/acme-servers")).toBe(false);
	});
});
