import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Formik } from "formik";
import { LocaleProvider } from "src/context";
import { createFetchRoutes, ztPki } from "src/test-utils/fetchRoutes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SSLCertificateField } from "./SSLCertificateField";
import { SSLOptionsFields } from "./SSLOptionsFields";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const certificates = [
	{
		id: 11,
		provider: "letsencrypt",
		nice_name: "certmgr.zeiler",
		domain_names: ["certmgr.zeiler"],
		expires_on: "2027-12-01T00:00:00.000Z",
		meta: { acme_server_id: 3 },
	},
	{
		id: 12,
		provider: "letsencrypt",
		nice_name: "www.example.com",
		domain_names: ["www.example.com"],
		expires_on: "2027-03-01T00:00:00.000Z",
		meta: {},
	},
];

function mount(initialValues: Record<string, unknown>) {
	const { fetchMock } = createFetchRoutes({
		"GET /api/nginx/acme-servers": [ztPki],
		"GET /api/nginx/certificates": certificates,
		"GET /api/nginx/certificates/dns-providers": [],
	});
	vi.stubGlobal("fetch", fetchMock);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<LocaleProvider>
				<Formik initialValues={initialValues} onSubmit={() => {}}>
					{({ values }) => (
						<>
							<SSLCertificateField allowNew />
							<SSLOptionsFields />
							<output data-testid="values">{JSON.stringify(values)}</output>
						</>
					)}
				</Formik>
			</LocaleProvider>
		</QueryClientProvider>,
	);
}

const values = () => JSON.parse(screen.getByTestId("values").textContent || "{}");

async function choose(label: string) {
	const control = (await screen.findByRole("combobox")) as HTMLElement;
	fireEvent.keyDown(control, { key: "ArrowDown", code: "ArrowDown", keyCode: 40 });
	fireEvent.click(await screen.findByText(label));
}

describe("SSLCertificateField", () => {
	it("lists a request option per ACME server and the issuer of existing certificates", async () => {
		mount({ certificateId: 0, meta: {} });
		const control = await screen.findByRole("combobox");
		await waitFor(() =>
			expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/nginx/acme-servers"), expect.anything()),
		);
		fireEvent.keyDown(control, { key: "ArrowDown", code: "ArrowDown", keyCode: 40 });
		expect(await screen.findByText("Request a new Certificate from ZT-PKI")).toBeInTheDocument();
		expect(screen.getByText("Request a new Certificate")).toBeInTheDocument();
		expect(screen.getByText(/^ZT-PKI — /)).toBeInTheDocument();
		expect(screen.getByText(/^Let's Encrypt — /)).toBeInTheDocument();
	});

	it("maps the ACME server option to certificateId new plus meta.acmeServerId and shows the notice", async () => {
		mount({ certificateId: 0, meta: {} });
		await choose("Request a new Certificate from ZT-PKI");
		await waitFor(() => expect(values()).toMatchObject({ certificateId: "new", meta: { acmeServerId: 3 } }));
		expect(await screen.findByText("Issued by ZT-PKI:")).toBeVisible();

		await choose("Request a new Certificate");
		await waitFor(() => expect(values().certificateId).toBe("new"));
		expect(values().meta.acmeServerId).toBeUndefined();
		expect(screen.queryByText("Issued by ZT-PKI:")).toBeNull();
	});

	it("clears meta.acmeServerId when an existing certificate is selected", async () => {
		mount({ certificateId: "new", meta: { acmeServerId: 3 } });
		await choose("www.example.com");
		await waitFor(() => expect(values().certificateId).toBe(12));
		expect(values().meta.acmeServerId).toBeUndefined();
	});
});
