#!/usr/bin/env bash
# End-to-end test for custom ACME servers.
#
# Starts the given NPM image next to Pebble (a test ACME server) that requires
# External Account Binding and serves its directory with a certificate from a
# private CA, then checks through the NPM API that:
#   - an ACME server can be created and its connection test passes,
#   - a certificate is issued by that server (HTTP-01), with Pebble's 30-day validity,
#   - a proxy host with certificate_id "new" gets a certificate from that server,
#   - nginx serves the issued certificate, renewal works,
#   - a server in use cannot be deleted, and the HMAC key never leaks.
#
# Usage: test/zeiler-acme-e2e/run.sh <npm-image>
set -euo pipefail

IMAGE="${1:?usage: $0 <npm-image>}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
PROJECT="npm-acme-e2e-$$"
export NPM_IMAGE="$IMAGE" E2E_WORK="$WORK" E2E_API_PORT="${E2E_API_PORT:-18181}"
COMPOSE=(docker compose -p "$PROJECT" -f "$DIR/docker-compose.yml")
API="http://127.0.0.1:${E2E_API_PORT}/api"
VALIDITY=2592000 # 30 days, configured in Pebble below

EAB_KID="kid-e2e"
EAB_HMAC="-$(openssl rand 32 | base64 | tr '+/' '-_' | tr -d '=\n')" # leading '-' on purpose: certbot must not read it as an option

step() { echo -e "\n==> $*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

cleanup() {
	local code=$?
	if [ "$code" -ne 0 ]; then
		"${COMPOSE[@]}" logs --no-color --tail 300 || true
	fi
	"${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
	rm -rf "$WORK"
	exit "$code"
}
trap cleanup EXIT

step "Creating test CA and Pebble configuration"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=NPM E2E Test Root" \
	-addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" \
	-keyout "$WORK/ca.key" -out "$WORK/ca.pem" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=pebble" \
	-keyout "$WORK/pebble.key" -out "$WORK/pebble.csr" 2>/dev/null
printf 'subjectAltName=DNS:pebble\nextendedKeyUsage=serverAuth\n' >"$WORK/ext.cnf"
openssl x509 -req -in "$WORK/pebble.csr" -CA "$WORK/ca.pem" -CAkey "$WORK/ca.key" -CAcreateserial \
	-days 2 -extfile "$WORK/ext.cnf" -out "$WORK/pebble.pem" 2>/dev/null
cat >"$WORK/pebble-config.json" <<EOF
{
  "pebble": {
    "listenAddress": "0.0.0.0:14000",
    "managementListenAddress": "0.0.0.0:15000",
    "certificate": "/e2e/pebble.pem",
    "privateKey": "/e2e/pebble.key",
    "httpPort": 80,
    "tlsPort": 443,
    "ocspResponderURL": "",
    "externalAccountBindingRequired": true,
    "externalAccountMACKeys": { "${EAB_KID}": "${EAB_HMAC}" },
    "profiles": {
      "default": { "description": "30 day certificates", "validityPeriod": ${VALIDITY} }
    }
  }
}
EOF
chmod 755 "$WORK"
chmod 644 "$WORK"/*

step "Starting NPM ($IMAGE) and Pebble"
"${COMPOSE[@]}" up -d

for _ in $(seq 1 90); do
	if curl -fsS "$API/" 2>/dev/null | jq -e '.status == "OK" and .setup == true' >/dev/null; then
		break
	fi
	sleep 2
done
curl -fsS "$API/" | jq -e '.status == "OK" and .setup == true' >/dev/null || fail "NPM API did not come up"

TOKEN="$(curl -fsS -X POST "$API/tokens" -H 'Content-Type: application/json' \
	-d '{"identity":"admin@example.com","secret":"e2e-changeme"}' | jq -r .token)"
[ -n "$TOKEN" ] && [ "$TOKEN" != "null" ] || fail "could not log in"

# api METHOD PATH [JSON] -> body in $BODY, status in $CODE
api() {
	local method=$1 path=$2 data=${3:-}
	local args=(-sS -X "$method" "$API$path" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json'
		-o "$WORK/body.json" -w '%{http_code}' --max-time 300)
	if [ -n "$data" ]; then
		args+=(--data "$data")
	fi
	CODE="$(curl "${args[@]}")"
	BODY="$(cat "$WORK/body.json")"
}
expect_code() {
	[ "$CODE" = "$1" ] || fail "expected HTTP $1, got $CODE: $BODY"
}

step "Creating ACME server"
api POST /nginx/acme-servers "$(jq -n --arg kid "$EAB_KID" --arg hmac "$EAB_HMAC" --rawfile ca "$WORK/ca.pem" \
	'{name: "Pebble E2E", directory_url: "https://pebble:14000/dir", eab_kid: $kid, eab_hmac_key: $hmac, ca_bundle: $ca}')"
expect_code 201
SERVER_ID="$(jq -r .id <<<"$BODY")"
jq -e '.has_eab_hmac_key == true and (has("eab_hmac_key") | not)' <<<"$BODY" >/dev/null ||
	fail "server response must flag, but not contain, the HMAC key: $BODY"

step "Testing ACME server connection"
api POST /nginx/acme-servers/test "$(jq -n --argjson id "$SERVER_ID" '{id: $id, directory_url: "https://pebble:14000/dir"}')"
expect_code 200
jq -e '.ok == true and .external_account_required == true' <<<"$BODY" >/dev/null || fail "connection test: $BODY"

step "Issuing a certificate from the ACME server (HTTP-01)"
api POST /nginx/certificates "$(jq -n --argjson id "$SERVER_ID" \
	'{provider: "letsencrypt", domain_names: ["app.e2e.test"], meta: {acme_server_id: $id, key_type: "ecdsa", dns_challenge: false}}')"
expect_code 201
CERT_ID="$(jq -r .id <<<"$BODY")"
jq -e --argjson id "$SERVER_ID" '.meta.acme_server_id == $id' <<<"$BODY" >/dev/null || fail "acme_server_id not stored: $BODY"
jq -e '.meta.letsencrypt_certificate.issuer | test("Pebble")' <<<"$BODY" >/dev/null || fail "certificate not issued by Pebble: $BODY"
LIFETIME="$(jq '.meta.letsencrypt_certificate.dates.to - .meta.letsencrypt_certificate.dates.from' <<<"$BODY")"
[ "$LIFETIME" -ge $((VALIDITY - 120)) ] && [ "$LIFETIME" -le $((VALIDITY + 120)) ] ||
	fail "expected ~30 day validity, got ${LIFETIME}s"

step "Creating a proxy host that requests a new certificate from the ACME server"
api POST /nginx/proxy-hosts "$(jq -n --argjson id "$SERVER_ID" \
	'{domain_names: ["host.e2e.test"], forward_scheme: "http", forward_host: "127.0.0.1", forward_port: 81,
	  certificate_id: "new", ssl_forced: false, hsts_enabled: true, meta: {acme_server_id: $id, dns_challenge: false}}')"
expect_code 201
HOST_CERT_ID="$(jq -r .certificate_id <<<"$BODY")"
[ "$HOST_CERT_ID" -gt 0 ] 2>/dev/null || fail "proxy host has no certificate: $BODY"
jq -e '.meta | has("acme_server_id") | not' <<<"$BODY" >/dev/null || fail "acme_server_id leaked into host meta: $BODY"
api GET "/nginx/certificates/$HOST_CERT_ID"
expect_code 200
jq -e --argjson id "$SERVER_ID" '.meta.acme_server_id == $id and (.meta.letsencrypt_certificate.issuer | test("Pebble"))' \
	<<<"$BODY" >/dev/null || fail "host certificate not from the ACME server: $BODY"

step "Host list shows the ACME server of the host's certificate"
api GET "/nginx/proxy-hosts?expand=certificate"
expect_code 200
jq -e --argjson id "$SERVER_ID" --argjson cid "$HOST_CERT_ID" \
	'.[] | select(.certificate_id == $cid) | .certificate.meta == {acme_server_id: $id}' <<<"$BODY" >/dev/null ||
	fail "host list must expose only acme_server_id in certificate meta: $BODY"

step "Checking that nginx serves the issued certificate"
SERVED_ISSUER=""
for _ in $(seq 1 15); do
	SERVED_ISSUER="$("${COMPOSE[@]}" exec -T npm sh -c \
		'echo | openssl s_client -connect 127.0.0.1:443 -servername host.e2e.test 2>/dev/null | openssl x509 -noout -issuer' || true)"
	grep -q Pebble <<<"$SERVED_ISSUER" && break
	sleep 2
done
grep -q Pebble <<<"$SERVED_ISSUER" || fail "nginx does not serve the Pebble certificate (issuer: $SERVED_ISSUER)"

step "HTTP/3: QUIC listener, Alt-Svc header (also with HSTS headers) and an h3 request"
"${COMPOSE[@]}" exec -T npm nginx -t </dev/null 2>&1 | grep -q "test is successful" || fail "nginx -t failed"
"${COMPOSE[@]}" exec -T npm sh -c "grep -Eq '^[[:space:]]*listen 443 quic;' /data/nginx/proxy_host/*.conf" </dev/null ||
	fail "proxy host config has no active QUIC listener"
"${COMPOSE[@]}" exec -T npm sh -c "awk 'NR>1 && \$2 ~ /:01BB\$/' /proc/net/udp /proc/net/udp6 | grep -q ." </dev/null ||
	fail "nginx does not listen on UDP 443"
HEADERS="$("${COMPOSE[@]}" exec -T npm curl -sk -D - -o /dev/null --resolve host.e2e.test:443:127.0.0.1 https://host.e2e.test/ </dev/null)"
grep -qi '^alt-svc: h3=":443"' <<<"$HEADERS" || fail "Alt-Svc header missing: $HEADERS"
grep -qi '^strict-transport-security:' <<<"$HEADERS" || fail "HSTS header missing (needed to prove Alt-Svc survives add_header): $HEADERS"
if "${COMPOSE[@]}" exec -T npm sh -c 'curl -V | grep -qi "HTTP3"' </dev/null; then
	H3="$("${COMPOSE[@]}" exec -T npm curl -sk --http3-only -o /dev/null -w '%{http_version}' \
		--resolve host.e2e.test:443:127.0.0.1 https://host.e2e.test/ </dev/null || true)"
	[ "$H3" = "3" ] || fail "HTTP/3 request failed (http_version=$H3)"
	echo "h3 request ok"
else
	echo "curl in the image has no HTTP/3 support; h3 request skipped (listener and Alt-Svc checked)"
fi

step "Renewing the certificate"
api POST "/nginx/certificates/$CERT_ID/renew"
expect_code 200
jq -e '.meta.letsencrypt_certificate.issuer | test("Pebble")' <<<"$BODY" >/dev/null || fail "renewed certificate: $BODY"

step "Deleting an ACME server that is in use must fail"
api DELETE "/nginx/acme-servers/$SERVER_ID"
expect_code 400

step "The HMAC key must not appear in API responses or logs"
api GET /nginx/acme-servers
expect_code 200
grep -qF -- "$EAB_HMAC" <<<"$BODY" && fail "HMAC key returned by the API"
if "${COMPOSE[@]}" logs --no-color npm 2>&1 | grep -qF -- "$EAB_HMAC"; then
	fail "HMAC key written to the NPM log"
fi

echo -e "\nAll custom ACME server end-to-end checks passed."
