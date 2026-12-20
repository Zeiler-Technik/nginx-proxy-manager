import { useQueryClient } from "@tanstack/react-query";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { Field, Form } from "formik";
import { type ReactNode, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import { type AcmeServer, createCertificate } from "src/api/backend";
import { AcmeServerNotice, Button, DNSProviderFields, DomainNamesField } from "src/components";
import { FormModal } from "src/components/Form";
import { T } from "src/locale";
import { showObjectSuccess } from "src/notifications";

const showDNSCertificateModal = (acmeServer?: AcmeServer) => {
	EasyModal.show(DNSCertificateModal, { acmeServer });
};

interface Props extends InnerModalProps {
	acmeServer?: AcmeServer;
}

const DNSCertificateModal = EasyModal.create(({ visible, remove, acmeServer }: Props) => {
	const queryClient = useQueryClient();
	const [errorMsg, setErrorMsg] = useState<ReactNode | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const onSubmit = async (values: any, { setSubmitting }: any) => {
		if (isSubmitting) return;
		setIsSubmitting(true);
		setErrorMsg(null);

		try {
			await createCertificate(values);
			showObjectSuccess("certificate", "saved");
			remove();
		} catch (err: any) {
			setErrorMsg(<T id={err.message} />);
		}
		queryClient.invalidateQueries({ queryKey: ["certificates"] });
		setIsSubmitting(false);
		setSubmitting(false);
	};

	return (
		<FormModal
			show={visible}
			onHide={remove}
			preventHide={isSubmitting}
			initialValues={
				{
					domainNames: [],
					provider: "letsencrypt",
					meta: {
						dnsChallenge: true,
						keyType: "ecdsa",
						...(acmeServer ? { acmeServerId: acmeServer.id } : {}),
					},
				} as any
			}
			onSubmit={onSubmit}
		>
			{({ onHide }) => (
				<Form>
					<Modal.Header closeButton>
						<Modal.Title>
							{acmeServer ? (
								<T id="acme-servers.via-dns" data={{ name: acmeServer.name }} />
							) : (
								<T id="object.add" tData={{ object: "lets-encrypt-via-dns" }} />
							)}
						</Modal.Title>
					</Modal.Header>
					<Modal.Body className="p-0">
						<Alert variant="danger" show={!!errorMsg} onClose={() => setErrorMsg(null)} dismissible>
							{errorMsg}
						</Alert>
						<div className="card m-0 border-0">
							<div className="card-body">
								{acmeServer ? <AcmeServerNotice server={acmeServer} dnsChallenge /> : null}
								<DomainNamesField isWildcardPermitted dnsProviderWildcardSupported />
								<Field name="meta.keyType">
									{({ field }: any) => (
										<div className="mb-3">
											<label htmlFor="keyType" className="form-label">
												<T id="certificates.key-type" />
											</label>
											<select id="keyType" className="form-select" {...field}>
												<option value="rsa">
													<T id="certificates.key-type-rsa" />
												</option>
												<option value="ecdsa">
													<T id="certificates.key-type-ecdsa" />
												</option>
											</select>
											<small className="form-text text-muted">
												<T id="certificates.key-type-description" />
											</small>
										</div>
									)}
								</Field>
								<DNSProviderFields />
							</div>
						</div>
					</Modal.Body>
					<Modal.Footer>
						<Button data-bs-dismiss="modal" onClick={onHide} disabled={isSubmitting}>
							<T id="cancel" />
						</Button>
						<Button
							type="submit"
							actionType="primary"
							className="ms-auto bg-pink"
							data-bs-dismiss="modal"
							isLoading={isSubmitting}
							disabled={isSubmitting}
						>
							<T id="save" />
						</Button>
					</Modal.Footer>
				</Form>
			)}
		</FormModal>
	);
});

export { showDNSCertificateModal };
