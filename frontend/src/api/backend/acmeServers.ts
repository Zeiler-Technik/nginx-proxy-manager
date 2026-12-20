import * as api from "./base";
import type { AcmeServer, AcmeServerTestResult } from "./models";

export interface AcmeServerPayload {
	name: string;
	directoryUrl: string;
	eabKid?: string;
	// Omitted on update = keep the stored key, "" = clear it
	eabHmacKey?: string;
	caBundle?: string;
}

export async function getAcmeServers(params = {}): Promise<AcmeServer[]> {
	return await api.get({
		url: "/nginx/acme-servers",
		params,
	});
}

export async function getAcmeServer(id: number): Promise<AcmeServer> {
	return await api.get({
		url: `/nginx/acme-servers/${id}`,
	});
}

export async function createAcmeServer(item: AcmeServerPayload): Promise<AcmeServer> {
	return await api.post({
		url: "/nginx/acme-servers",
		data: item,
	});
}

export async function updateAcmeServer(id: number, item: AcmeServerPayload): Promise<AcmeServer> {
	return await api.put({
		url: `/nginx/acme-servers/${id}`,
		data: item,
	});
}

export async function deleteAcmeServer(id: number): Promise<boolean> {
	return await api.del({
		url: `/nginx/acme-servers/${id}`,
	});
}

export async function testAcmeServer(data: {
	directoryUrl: string;
	caBundle?: string;
	id?: number;
}): Promise<AcmeServerTestResult> {
	return await api.post({
		url: "/nginx/acme-servers/test",
		data,
	});
}
