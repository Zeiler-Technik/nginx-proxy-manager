/**
 * HTTP/3 (QUIC) is opt-in with ENABLE_HTTP3, because it needs UDP 443 published and
 * allowed through firewalls; advertising it without that slows clients down.
 *
 * @param   {Object}  [env]
 * @returns {boolean}
 */
const http3Enabled = (env = process.env) => {
	const value = `${env.ENABLE_HTTP3 || ""}`.toLowerCase();
	return value === "on" || value === "true" || value === "1" || value === "yes";
};

export { http3Enabled };
