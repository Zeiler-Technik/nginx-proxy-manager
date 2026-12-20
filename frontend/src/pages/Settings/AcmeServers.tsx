import { IconPencil, IconTrash } from "@tabler/icons-react";
import { Alert } from "react-bootstrap";
import { Button, Loading } from "src/components";
import { useAcmeServers, useDeleteAcmeServer } from "src/hooks";
import { intl, T } from "src/locale";
import { showAcmeServerModal, showDeleteConfirmModal } from "src/modals";
import { showObjectSuccess } from "src/notifications";

export default function AcmeServers() {
	const { data, isLoading, error } = useAcmeServers();
	const { mutateAsync: deleteAcmeServer } = useDeleteAcmeServer();

	const handleDelete = async (id: number) => {
		await deleteAcmeServer(id);
		showObjectSuccess("acme-server", "deleted");
	};

	return (
		<div className="card-body">
			<div className="d-flex flex-wrap align-items-start gap-3 mb-3">
				<div className="flex-fill">
					<h3 className="mb-1">
						<T id="acme-servers" />
					</h3>
					<p className="text-secondary mb-0">
						<T id="acme-servers.description" />
					</p>
				</div>
				<Button actionType="primary" className="bg-pink" onClick={() => showAcmeServerModal()}>
					<T id="object.add" tData={{ object: "acme-server" }} />
				</Button>
			</div>

			{isLoading ? <Loading noLogo /> : null}
			{!isLoading && error ? (
				<Alert variant="danger" show>
					{error.message}
				</Alert>
			) : null}

			{!isLoading && !error && !data?.length ? (
				<div className="border border-dashed rounded p-4 text-center text-secondary">
					<T id="acme-servers.empty" />
				</div>
			) : null}

			{data?.length ? (
				<div className="table-responsive border rounded">
					<table className="table table-vcenter card-table mb-0">
						<thead>
							<tr>
								<th>
									<T id="column.name" />
								</th>
								<th>
									<T id="acme-servers.directory-url" />
								</th>
								<th>
									<T id="acme-servers.eab" />
								</th>
								<th>
									<T id="acme-servers.trusted-root" />
								</th>
								<th>
									<T id="certificates" />
								</th>
								<th className="w-1">
									<span className="visually-hidden">
										<T id="column.actions" />
									</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{data.map((server) => (
								<tr key={server.id}>
									<td className="fw-bold">{server.name}</td>
									<td className="font-monospace text-break">{server.directoryUrl}</td>
									<td>
										{server.eabKid ? (
											<span className="font-monospace">{server.eabKid}</span>
										) : (
											<span className="text-secondary">
												<T id="acme-servers.eab.none" />
											</span>
										)}
									</td>
									<td>
										<T
											id={
												server.caBundle
													? "acme-servers.trusted-root.custom"
													: "acme-servers.trusted-root.system"
											}
										/>
									</td>
									<td>{server.certificateCount}</td>
									<td className="text-nowrap">
										<button
											type="button"
											className="btn btn-icon btn-sm btn-ghost-secondary me-1"
											title={intl.formatMessage({ id: "object.edit" }, { object: server.name })}
											aria-label={intl.formatMessage(
												{ id: "object.edit" },
												{ object: server.name },
											)}
											onClick={() => showAcmeServerModal(server)}
										>
											<IconPencil size={16} />
										</button>
										<button
											type="button"
											className="btn btn-icon btn-sm btn-ghost-danger"
											title={intl.formatMessage({ id: "object.delete" }, { object: server.name })}
											aria-label={intl.formatMessage(
												{ id: "object.delete" },
												{ object: server.name },
											)}
											onClick={() =>
												showDeleteConfirmModal({
													title: <T id="object.delete" tData={{ object: "acme-server" }} />,
													onConfirm: () => handleDelete(server.id),
													children: (
														<T
															id="acme-servers.delete.content"
															data={{ name: server.name, count: server.certificateCount }}
														/>
													),
												})
											}
										>
											<IconTrash size={16} />
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}
		</div>
	);
}
