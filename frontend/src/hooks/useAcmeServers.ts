import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type AcmeServer,
	type AcmeServerPayload,
	createAcmeServer,
	deleteAcmeServer,
	getAcmeServers,
	updateAcmeServer,
} from "src/api/backend";

const fetchAcmeServers = () => {
	return getAcmeServers();
};

const useAcmeServers = (options = {}) => {
	return useQuery<AcmeServer[], Error>({
		queryKey: ["acme-servers"],
		queryFn: () => fetchAcmeServers(),
		staleTime: 60 * 1000,
		...options,
	});
};

const useSaveAcmeServer = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, data }: { id?: number; data: AcmeServerPayload }) =>
			id ? updateAcmeServer(id, data) : createAcmeServer(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["acme-servers"] });
			queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
		},
	});
};

const useDeleteAcmeServer = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => deleteAcmeServer(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["acme-servers"] });
			queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
		},
	});
};

export { fetchAcmeServers, useAcmeServers, useDeleteAcmeServer, useSaveAcmeServer };
