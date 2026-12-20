import { IconInfoCircle } from "@tabler/icons-react";
import type { AcmeServer } from "src/api/backend";
import { T } from "src/locale";

interface Props {
	server: AcmeServer;
	dnsChallenge?: boolean;
}

/**
 * Explains which ACME server will issue a certificate and what that
 * server needs to be able to reach for validation.
 */
export function AcmeServerNotice({ server, dnsChallenge }: Props) {
	return (
		<div className="alert alert-info d-flex gap-2" role="note">
			<IconInfoCircle size={18} className="flex-shrink-0 mt-1" />
			<div>
				<div>
					<T id="acme-servers.issued-by" data={{ name: server.name }} />{" "}
					<code className="text-break">{server.directoryUrl}</code>
				</div>
				<div className="text-secondary mt-1">
					<T id={dnsChallenge ? "acme-servers.dns-hint" : "acme-servers.http-hint"} />
				</div>
			</div>
		</div>
	);
}
