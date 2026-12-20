import { Fragment } from "react";
import { useNavigate } from "react-router-dom";
import { useAcmeServers, useUser } from "src/hooks";
import { T } from "src/locale";
import { showCustomCertificateModal, showDNSCertificateModal, showHTTPCertificateModal } from "src/modals";
import { isAdmin } from "src/modules/Permissions";

/**
 * Items of the "Add Certificate" dropdown: Let's Encrypt, one group per
 * configured ACME server, and custom certificates.
 */
export default function AddCertificateMenu() {
	const navigate = useNavigate();
	const { data: acmeServers } = useAcmeServers();
	const { data: currentUser } = useUser("me");

	return (
		<div className="dropdown-menu">
			{acmeServers?.length ? (
				<h6 className="dropdown-header">
					<T id="lets-encrypt" />
				</h6>
			) : null}
			<a
				className="dropdown-item"
				href="#"
				onClick={(e) => {
					e.preventDefault();
					showHTTPCertificateModal();
				}}
			>
				<T id="lets-encrypt-via-http" />
			</a>
			<a
				className="dropdown-item"
				href="#"
				onClick={(e) => {
					e.preventDefault();
					showDNSCertificateModal();
				}}
			>
				<T id="lets-encrypt-via-dns" />
			</a>
			{acmeServers?.map((server) => (
				<Fragment key={server.id}>
					<div className="dropdown-divider" />
					<h6 className="dropdown-header">{server.name}</h6>
					<a
						className="dropdown-item"
						href="#"
						onClick={(e) => {
							e.preventDefault();
							showHTTPCertificateModal(server);
						}}
					>
						<T id="acme-servers.via-http" data={{ name: server.name }} />
					</a>
					<a
						className="dropdown-item"
						href="#"
						onClick={(e) => {
							e.preventDefault();
							showDNSCertificateModal(server);
						}}
					>
						<T id="acme-servers.via-dns" data={{ name: server.name }} />
					</a>
				</Fragment>
			))}
			<div className="dropdown-divider" />
			<a
				className="dropdown-item"
				href="#"
				onClick={(e) => {
					e.preventDefault();
					showCustomCertificateModal();
				}}
			>
				<T id="certificates.custom" />
			</a>
			{isAdmin(currentUser?.roles) ? (
				<>
					<div className="dropdown-divider" />
					<a
						className="dropdown-item text-pink"
						href="/settings?section=acme-servers"
						onClick={(e) => {
							e.preventDefault();
							navigate("/settings?section=acme-servers");
						}}
					>
						<T id="acme-servers.manage" />
					</a>
				</>
			) : null}
		</div>
	);
}
