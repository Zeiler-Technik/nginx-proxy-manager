import { IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { Field, Form } from "formik";
import { type ReactNode, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import { type AcmeServer, type AcmeServerPayload, type AcmeServerTestResult, testAcmeServer } from "src/api/backend";
import { Button } from "src/components";
import { FormModal } from "src/components/Form";
import { useSaveAcmeServer } from "src/hooks";
import { intl, T } from "src/locale";
import { validateString } from "src/modules/Validations";
import { showObjectSuccess } from "src/notifications";

const showAcmeServerModal = (acmeServer?: AcmeServer) => {
	EasyModal.show(AcmeServerModal, { acmeServer });
};

interface Props extends InnerModalProps {
	acmeServer?: AcmeServer;
}

interface FormValues {
	name: string;
	directoryUrl: string;
	eabKid: string;
	eabHmacKey: string;
	clearEabHmacKey: boolean;
	caBundle: string;
}

const validateDirectoryUrl = (value: string) => {
	if (!value) {
		return "acme-servers.directory-url.required";
	}
	try {
		const url = new URL(value);
		if (url.protocol !== "https:") {
			return "acme-servers.directory-url.invalid";
		}
	} catch {
		return "acme-servers.directory-url.invalid";
	}
	return undefined;
};

/**
 * Builds the API payload. On update an empty HMAC field keeps the stored key,
 * unless the user explicitly asked to remove it.
 */
const buildPayload = (values: FormValues, isEdit: boolean): AcmeServerPayload => {
	const payload: AcmeServerPayload = {
		name: values.name.trim(),
		directoryUrl: values.directoryUrl.trim(),
		eabKid: values.eabKid.trim(),
		caBundle: values.caBundle.trim(),
	};
	if (values.eabHmacKey.trim()) {
		payload.eabHmacKey = values.eabHmacKey.trim();
	} else if (!isEdit || values.clearEabHmacKey) {
		payload.eabHmacKey = "";
	}
	return payload;
};

const AcmeServerModal = EasyModal.create(({ visible, remove, acmeServer }: Props) => {
	const isEdit = !!acmeServer;
	const { mutate: saveAcmeServer } = useSaveAcmeServer();
	const [errorMsg, setErrorMsg] = useState<ReactNode | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isTesting, setIsTesting] = useState(false);
	const [testResult, setTestResult] = useState<AcmeServerTestResult | null>(null);

	const onSubmit = async (values: FormValues, { setSubmitting }: any) => {
		if (isSubmitting) return;
		setIsSubmitting(true);
		setErrorMsg(null);

		saveAcmeServer(
			{ id: acmeServer?.id, data: buildPayload(values, isEdit) },
			{
				onError: (err: any) => setErrorMsg(<T id={err.message} />),
				onSuccess: () => {
					showObjectSuccess("acme-server", "saved");
					remove();
				},
				onSettled: () => {
					setIsSubmitting(false);
					setSubmitting(false);
				},
			},
		);
	};

	const handleTest = async (values: FormValues) => {
		setIsTesting(true);
		setErrorMsg(null);
		setTestResult(null);
		try {
			const result = await testAcmeServer({
				directoryUrl: values.directoryUrl.trim(),
				caBundle: values.caBundle.trim() || undefined,
				id: acmeServer?.id,
			});
			setTestResult(result);
		} catch (err: any) {
			setTestResult({ ok: false, error: err.message });
		}
		setIsTesting(false);
	};

	const missingEab = (values: FormValues) =>
		!!testResult?.ok &&
		!!testResult.externalAccountRequired &&
		(!values.eabKid.trim() || (!values.eabHmacKey.trim() && !acmeServer?.hasEabHmacKey));

	return (
		<FormModal
			show={visible}
			onHide={remove}
			preventHide={isSubmitting || isTesting}
			initialValues={
				{
					name: acmeServer?.name ?? "",
					directoryUrl: acmeServer?.directoryUrl ?? "",
					eabKid: acmeServer?.eabKid ?? "",
					eabHmacKey: "",
					clearEabHmacKey: false,
					caBundle: acmeServer?.caBundle ?? "",
				} as FormValues
			}
			onSubmit={onSubmit}
		>
			{({ onHide, values }) => (
				<Form>
					<Modal.Header closeButton>
						<Modal.Title>
							<T id={isEdit ? "object.edit" : "object.add"} tData={{ object: "acme-server" }} />
						</Modal.Title>
					</Modal.Header>
					<Modal.Body>
						<Alert variant="danger" show={!!errorMsg} onClose={() => setErrorMsg(null)} dismissible>
							{errorMsg}
						</Alert>
						<Field name="name" validate={validateString(1, 100)}>
							{({ field, form }: any) => (
								<div className="mb-3">
									<label htmlFor="acmeServerName" className="form-label">
										<T id="column.name" />
									</label>
									<input
										id="acmeServerName"
										type="text"
										required
										autoComplete="off"
										placeholder="Internal PKI"
										className={`form-control ${form.errors.name && form.touched.name ? "is-invalid" : ""}`}
										{...field}
									/>
									{form.errors.name && form.touched.name ? (
										<div className="invalid-feedback">{form.errors.name}</div>
									) : null}
									<small className="form-hint">
										<T id="acme-servers.name.description" />
									</small>
								</div>
							)}
						</Field>
						<Field name="directoryUrl" validate={validateDirectoryUrl}>
							{({ field, form }: any) => (
								<div className="mb-3">
									<label htmlFor="acmeServerDirectoryUrl" className="form-label">
										<T id="acme-servers.directory-url" />
									</label>
									<input
										id="acmeServerDirectoryUrl"
										type="url"
										required
										autoComplete="off"
										placeholder="https://ca.example.com/acme/directory"
										className={`form-control font-monospace ${form.errors.directoryUrl && form.touched.directoryUrl ? "is-invalid" : ""}`}
										{...field}
										onChange={(e) => {
											field.onChange(e);
											setTestResult(null);
										}}
									/>
									{form.errors.directoryUrl && form.touched.directoryUrl ? (
										<div className="invalid-feedback">
											<T id={form.errors.directoryUrl} />
										</div>
									) : null}
								</div>
							)}
						</Field>
						<div className="row">
							<div className="col-md-6">
								<Field name="eabKid">
									{({ field }: any) => (
										<div className="mb-3">
											<label htmlFor="acmeServerEabKid" className="form-label">
												<T id="acme-servers.eab-kid" />{" "}
												<span className="text-secondary">
													(<T id="optional" />)
												</span>
											</label>
											<input
												id="acmeServerEabKid"
												type="text"
												autoComplete="off"
												className="form-control font-monospace"
												{...field}
											/>
										</div>
									)}
								</Field>
							</div>
							<div className="col-md-6">
								<Field name="eabHmacKey">
									{({ field }: any) => (
										<div className="mb-3">
											<label htmlFor="acmeServerEabHmacKey" className="form-label">
												<T id="acme-servers.eab-hmac-key" />{" "}
												<span className="text-secondary">
													(<T id="optional" />)
												</span>
											</label>
											<input
												id="acmeServerEabHmacKey"
												type="password"
												autoComplete="new-password"
												className="form-control"
												placeholder={
													acmeServer?.hasEabHmacKey
														? intl.formatMessage({
																id: "acme-servers.eab-hmac-key.unchanged",
															})
														: undefined
												}
												disabled={values.clearEabHmacKey}
												{...field}
											/>
										</div>
									)}
								</Field>
							</div>
						</div>
						{acmeServer?.hasEabHmacKey ? (
							<Field name="clearEabHmacKey" type="checkbox">
								{({ field }: any) => (
									<label className="form-check mb-3">
										<input className="form-check-input" type="checkbox" {...field} />
										<span className="form-check-label">
											<T id="acme-servers.eab-hmac-key.clear" />
										</span>
									</label>
								)}
							</Field>
						) : null}
						<Field name="caBundle">
							{({ field }: any) => (
								<div className="mb-3">
									<label htmlFor="acmeServerCaBundle" className="form-label">
										<T id="acme-servers.ca-bundle" />{" "}
										<span className="text-secondary">
											(<T id="optional" />)
										</span>
									</label>
									<textarea
										id="acmeServerCaBundle"
										rows={4}
										className="form-control font-monospace"
										placeholder="-----BEGIN CERTIFICATE-----"
										{...field}
										onChange={(e) => {
											field.onChange(e);
											setTestResult(null);
										}}
									/>
									<small className="form-hint">
										<T id="acme-servers.ca-bundle.description" />
									</small>
								</div>
							)}
						</Field>
						{testResult ? (
							<div
								role="status"
								className={`alert ${testResult.ok && !missingEab(values) ? "alert-success" : "alert-danger"} mb-0`}
							>
								{testResult.ok ? (
									<>
										<div className="d-flex align-items-center gap-2">
											<IconCircleCheck size={16} />
											<T id="acme-servers.test.ok" />
										</div>
										{testResult.externalAccountRequired ? (
											<div className="mt-1">
												<T
													id={
														missingEab(values)
															? "acme-servers.test.eab-missing"
															: "acme-servers.test.eab-required"
													}
												/>
											</div>
										) : null}
									</>
								) : (
									<div className="d-flex align-items-start gap-2">
										<IconAlertTriangle size={16} className="flex-shrink-0 mt-1" />
										<div>
											<T id="acme-servers.test.failed" />
											{testResult.error ? (
												<div className="text-break mt-1">{testResult.error}</div>
											) : null}
										</div>
									</div>
								)}
							</div>
						) : null}
					</Modal.Body>
					<Modal.Footer>
						<Button data-bs-dismiss="modal" onClick={onHide} disabled={isSubmitting || isTesting}>
							<T id="cancel" />
						</Button>
						<div className="ms-auto">
							<Button
								type="button"
								actionType="secondary"
								className="me-3"
								isLoading={isTesting}
								disabled={isSubmitting || !!validateDirectoryUrl(values.directoryUrl.trim())}
								onClick={() => handleTest(values)}
							>
								<T id="acme-servers.test" />
							</Button>
							<Button
								type="submit"
								actionType="primary"
								className="bg-pink"
								isLoading={isSubmitting}
								disabled={isSubmitting || isTesting}
							>
								<T id="save" />
							</Button>
						</div>
					</Modal.Footer>
				</Form>
			)}
		</FormModal>
	);
});

export { showAcmeServerModal };
