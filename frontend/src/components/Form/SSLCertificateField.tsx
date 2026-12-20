import { IconShield } from "@tabler/icons-react";
import { Field, useFormikContext } from "formik";
import Select, { type ActionMeta, components, type OptionProps } from "react-select";
import type { Certificate } from "src/api/backend";
import { useLocaleState } from "src/context";
import { useAcmeServers, useCertificates } from "src/hooks";
import { formatDateTime, intl, T } from "src/locale";

// "new" requests a Let's Encrypt certificate, "new:<id>" one from that ACME server
const NEW_ACME_PREFIX = "new:";

interface CertOption {
	readonly value: number | string;
	readonly label: string;
	readonly subLabel: string;
	readonly icon: React.ReactNode;
}

const Option = (props: OptionProps<CertOption>) => {
	return (
		<components.Option {...props}>
			<div className="flex-fill">
				<div className="font-weight-medium">
					{props.data.icon} <strong>{props.data.label}</strong>
				</div>
				<div className="text-secondary mt-1 ps-3">{props.data.subLabel}</div>
			</div>
		</components.Option>
	);
};

interface Props {
	id?: string;
	name?: string;
	label?: string;
	required?: boolean;
	allowNew?: boolean;
	forHttp?: boolean; // the sslForced, http2Support, hstsEnabled, hstsSubdomains fields
}
export function SSLCertificateField({
	name = "certificateId",
	label = "ssl-certificate",
	id = "certificateId",
	required,
	allowNew,
	forHttp = true,
}: Props) {
	const { locale } = useLocaleState();
	const { isLoading, isError, error, data } = useCertificates();
	const { data: acmeServers } = useAcmeServers({ enabled: !!allowNew || !!data?.length });
	const { values, setFieldValue } = useFormikContext();
	const v: any = values || {};

	const handleChange = (newValue: any, _actionMeta: ActionMeta<CertOption>) => {
		const selected = newValue?.value;
		const isNewFromAcmeServer = typeof selected === "string" && selected.startsWith(NEW_ACME_PREFIX);
		setFieldValue(name, isNewFromAcmeServer ? "new" : selected);
		setFieldValue(
			"meta.acmeServerId",
			isNewFromAcmeServer ? Number.parseInt(selected.slice(NEW_ACME_PREFIX.length), 10) : undefined,
		);
		const {
			sslForced,
			http2Support,
			hstsEnabled,
			hstsSubdomains,
			dnsChallenge,
			dnsProvider,
			dnsProviderCredentials,
			propagationSeconds,
		} = v;
		if (forHttp && !newValue?.value) {
			sslForced && setFieldValue("sslForced", false);
			http2Support && setFieldValue("http2Support", false);
			hstsEnabled && setFieldValue("hstsEnabled", false);
			hstsSubdomains && setFieldValue("hstsSubdomains", false);
		}
		if (selected !== "new" && !isNewFromAcmeServer) {
			dnsChallenge && setFieldValue("dnsChallenge", undefined);
			dnsProvider && setFieldValue("dnsProvider", undefined);
			dnsProviderCredentials && setFieldValue("dnsProviderCredentials", undefined);
			propagationSeconds && setFieldValue("propagationSeconds", undefined);
		}
	};

	const issuerName = (cert: Certificate) => {
		if (cert.provider !== "letsencrypt") {
			return cert.provider;
		}
		const acmeServerId = cert.meta?.acmeServerId;
		if (acmeServerId) {
			return (
				acmeServers?.find((server) => server.id === acmeServerId)?.name ??
				intl.formatMessage({ id: "acme-servers.unknown" }, { id: acmeServerId })
			);
		}
		return intl.formatMessage({ id: "lets-encrypt" });
	};

	const options: CertOption[] =
		data?.map((cert: Certificate) => ({
			value: cert.id,
			label: cert.niceName,
			subLabel: `${issuerName(cert)} — ${intl.formatMessage({ id: "expires.on" }, { date: cert.expiresOn ? formatDateTime(cert.expiresOn, locale) : "N/A" })}`,
			icon: <IconShield size={14} className="text-pink" />,
		})) || [];

	// Prepend the Add New options: one per ACME server, Let's Encrypt first
	if (allowNew) {
		const newOptions: CertOption[] = [
			{
				value: "new",
				label: intl.formatMessage({ id: "certificates.request.title" }),
				subLabel: intl.formatMessage({ id: "certificates.request.subtitle" }),
				icon: <IconShield size={14} className="text-lime" />,
			},
			...(acmeServers ?? []).map((server) => ({
				value: `${NEW_ACME_PREFIX}${server.id}`,
				label: intl.formatMessage({ id: "acme-servers.request.title" }, { name: server.name }),
				subLabel: server.directoryUrl,
				icon: <IconShield size={14} className="text-purple" />,
			})),
		];
		options.unshift(...newOptions);
	}

	// Prepend the None option
	if (!required) {
		options?.unshift({
			value: 0,
			label: intl.formatMessage({ id: "certificate.none.title" }),
			subLabel: forHttp
				? intl.formatMessage({ id: "certificate.none.subtitle.for-http" })
				: intl.formatMessage({ id: "certificate.none.subtitle" }),
			icon: <IconShield size={14} className="text-red" />,
		});
	}

	return (
		<Field name={name}>
			{({ field, form }: any) => (
				<div className="mb-3">
					<label className="form-label" htmlFor={id}>
						<T id={label} />
					</label>
					{isLoading ? <div className="placeholder placeholder-lg col-12 my-3 placeholder-glow" /> : null}
					{isError ? <div className="invalid-feedback">{`${error}`}</div> : null}
					{!isLoading && !isError ? (
						<Select
							className="react-select-container"
							classNamePrefix="react-select"
							defaultValue={
								options.find(
									(o) =>
										o.value ===
										(field.value === "new" && v?.meta?.acmeServerId
											? `${NEW_ACME_PREFIX}${v.meta.acmeServerId}`
											: field.value),
								) || options[0]
							}
							options={options}
							components={{ Option }}
							styles={{
								option: (base) => ({
									...base,
									height: "100%",
								}),
							}}
							onChange={handleChange}
						/>
					) : null}
					{form.errors[field.name] ? (
						<div className="invalid-feedback">
							{form.errors[field.name] && form.touched[field.name] ? form.errors[field.name] : null}
						</div>
					) : null}
				</div>
			)}
		</Field>
	);
}
