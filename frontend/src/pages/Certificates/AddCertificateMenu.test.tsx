import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EasyModal from "ez-modal-react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createFetchRoutes, ztPki } from "src/test-utils/fetchRoutes";
import { afterEach, describe, expect, it, vi } from "vitest";
import AddCertificateMenu from "./AddCertificateMenu";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function mount(roles: string[], servers: unknown[] = [ztPki]) {
	const { fetchMock, calls } = createFetchRoutes({
		"GET /api/nginx/acme-servers": servers,
		"GET /api/users/me": { id: 1, name: "Admin", roles, permissions: {} },
		"POST /api/nginx/certificates": (body: unknown) => ({ id: 9, ...(body as object) }),
	});
	vi.stubGlobal("fetch", fetchMock);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter initialEntries={["/certificates"]}>
				<Routes>
					<Route path="/certificates" element={<AddCertificateMenu />} />
					<Route path="/settings" element={<h1>Settings page</h1>} />
				</Routes>
			</MemoryRouter>
			<EasyModal.Provider />
		</QueryClientProvider>,
	);
	return calls;
}

describe("AddCertificateMenu", () => {
	it("offers Let's Encrypt plus HTTP and DNS entries per ACME server", async () => {
		mount(["admin"]);
		expect(await screen.findByText("ZT-PKI via HTTP")).toBeInTheDocument();
		expect(screen.getByText("ZT-PKI via DNS")).toBeInTheDocument();
		expect(screen.getByText("Let's Encrypt via HTTP")).toBeInTheDocument();
		expect(screen.getByText("Let's Encrypt via DNS")).toBeInTheDocument();
		expect(screen.getByText("Custom Certificate")).toBeInTheDocument();
		expect(await screen.findByText("Manage ACME servers…")).toBeInTheDocument();
	});

	it("hides the settings link from non-admins and keeps Let's Encrypt without servers", async () => {
		const calls = mount([], []);
		await waitFor(() => expect(calls.some((c) => c.url === "/api/users/me")).toBe(true));
		await waitFor(() => expect(calls.some((c) => c.url === "/api/nginx/acme-servers")).toBe(true));
		expect(screen.getByText("Let's Encrypt via HTTP")).toBeInTheDocument();
		expect(document.querySelector("[data-translation-id='acme-servers.via-http']")).toBeNull();
		expect(document.querySelector(".dropdown-header")).toBeNull();
		expect(screen.queryByText("Manage ACME servers…")).toBeNull();
	});

	it("requests a certificate from the chosen ACME server without the public reachability test", async () => {
		const calls = mount(["admin"]);
		fireEvent.click(await screen.findByText("ZT-PKI via HTTP"));

		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("ZT-PKI via HTTP");
		expect(dialog).toHaveTextContent("https://certmgr.zeiler/acme/directory");
		expect(screen.queryByRole("button", { name: "Test" })).toBeNull();

		const input = screen.getByRole("combobox", { expanded: false });
		fireEvent.change(input, { target: { value: "app.zeiler" } });
		fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });
		await waitFor(() => expect(input).toHaveValue(""));

		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(calls.some((c) => c.method === "POST" && c.url === "/api/nginx/certificates")).toBe(true),
		);
		expect(calls.find((c) => c.url === "/api/nginx/certificates")?.body).toEqual({
			domain_names: ["app.zeiler"],
			provider: "letsencrypt",
			meta: { key_type: "ecdsa", acme_server_id: 3 },
		});
	});

	it("opens the ACME server settings from the menu", async () => {
		mount(["admin"]);
		fireEvent.click(await screen.findByText("Manage ACME servers…"));
		expect(await screen.findByRole("heading", { name: "Settings page" })).toBeVisible();
	});
});
