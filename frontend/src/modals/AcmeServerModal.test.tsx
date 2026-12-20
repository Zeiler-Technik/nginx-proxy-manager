import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EasyModal from "ez-modal-react";
import { camelizeKeys } from "humps";
import type { AcmeServer } from "src/api/backend";
import { createFetchRoutes, ztPki } from "src/test-utils/fetchRoutes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showAcmeServerModal } from "./AcmeServerModal";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function mount(routes: Record<string, unknown>) {
	const { fetchMock, calls } = createFetchRoutes(routes);
	vi.stubGlobal("fetch", fetchMock);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<EasyModal.Provider />
		</QueryClientProvider>,
	);
	return calls;
}

describe("AcmeServerModal", () => {
	it("tests the directory and creates a server with all fields", async () => {
		const calls = mount({
			"POST /api/nginx/acme-servers/test": {
				ok: true,
				external_account_required: true,
				endpoints: { new_account: "a", new_nonce: "n", new_order: "o" },
			},
			"POST /api/nginx/acme-servers": { ...ztPki, id: 7 },
		});
		await act(async () => {
			showAcmeServerModal();
		});

		fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "ZT-PKI" } });
		fireEvent.change(screen.getByLabelText("ACME Directory URL"), {
			target: { value: "https://certmgr.zeiler/acme/directory" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
		await screen.findByText(/requires External Account Binding \(EAB\), but/);
		expect(calls.find((c) => c.url === "/api/nginx/acme-servers/test")?.body).toEqual({
			directory_url: "https://certmgr.zeiler/acme/directory",
		});

		fireEvent.change(screen.getByLabelText(/EAB Key ID/), { target: { value: "cm_7f3a91c2" } });
		fireEvent.change(screen.getByLabelText(/EAB HMAC Key/), { target: { value: "secret" } });
		expect(await screen.findByText("The server requires External Account Binding (EAB).")).toBeVisible();

		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(calls.some((c) => c.method === "POST" && c.url === "/api/nginx/acme-servers")).toBe(true),
		);
		expect(calls.find((c) => c.url === "/api/nginx/acme-servers")?.body).toEqual({
			name: "ZT-PKI",
			directory_url: "https://certmgr.zeiler/acme/directory",
			eab_kid: "cm_7f3a91c2",
			eab_hmac_key: "secret",
			ca_bundle: "",
		});
	});

	it("keeps the stored HMAC key when editing without entering a new one", async () => {
		const calls = mount({ "PUT /api/nginx/acme-servers/3": { ...ztPki, name: "ZT PKI" } });
		await act(async () => {
			showAcmeServerModal(camelizeKeys(ztPki) as unknown as AcmeServer);
		});

		const hmac = await screen.findByLabelText(/EAB HMAC Key/);
		expect(hmac).toHaveAttribute("placeholder", "•••••••• (unchanged)");
		expect(hmac).toHaveValue("");
		fireEvent.change(screen.getByLabelText("Name"), { target: { value: "ZT PKI" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
		const body = calls.find((c) => c.method === "PUT")?.body;
		expect(body).not.toHaveProperty("eab_hmac_key");
		expect(body).toMatchObject({ name: "ZT PKI", eab_kid: "cm_7f3a91c2" });
	});

	it("clears the stored HMAC key only when asked to", async () => {
		const calls = mount({ "PUT /api/nginx/acme-servers/3": ztPki });
		await act(async () => {
			showAcmeServerModal(camelizeKeys(ztPki) as unknown as AcmeServer);
		});
		fireEvent.click(await screen.findByLabelText("Remove the stored EAB HMAC key"));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
		expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({ eab_hmac_key: "" });
	});

	it("shows the error when the directory cannot be loaded", async () => {
		mount({ "POST /api/nginx/acme-servers/test": { ok: false, error: "self-signed certificate in chain" } });
		await act(async () => {
			showAcmeServerModal();
		});
		fireEvent.change(await screen.findByLabelText("ACME Directory URL"), {
			target: { value: "https://ca.internal/acme/directory" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
		expect(await screen.findByText("The ACME directory could not be loaded.")).toBeVisible();
		expect(screen.getByText("self-signed certificate in chain")).toBeVisible();
	});
});
