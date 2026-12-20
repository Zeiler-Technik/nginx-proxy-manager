# Zeiler-Technik build of Nginx Proxy Manager

This fork adds **custom ACME servers** (e.g. an internal PKI) next to Let's Encrypt.
The feature is proposed upstream; until it is merged, images are built here.

| Branch / tag | Purpose |
|---|---|
| `feat/custom-acme-servers` | the feature only, based on upstream `develop` (upstream PR) |
| `zeiler` (default) | feature + CI/release workflows + end-to-end test |
| `release/vX.Y.Z-acme`, tag `vX.Y.Z-acme` | Zeiler commits applied onto upstream release `vX.Y.Z` |

Image: `ghcr.io/zeiler-technik/nginx-proxy-manager:<version>-acme` (and `latest-acme`).

- `.github/workflows/zeiler-ci.yml` – backend/frontend lint and tests, image build,
  upstream host-header smoke test and `test/zeiler-acme-e2e/run.sh` (Pebble with EAB).
- `.github/workflows/zeiler-release.yml` – daily: builds every new upstream release;
  fails without publishing if the Zeiler commits do not apply cleanly or a test fails.

Updating a server: change the version in the `image:` line of `docker-compose.yml`,
then `docker compose pull && docker compose up -d`.

## HTTP/3 (QUIC)

Opt-in: set `ENABLE_HTTP3=true` and publish UDP 443 next to TCP 443:

```yaml
    environment:
      ENABLE_HTTP3: "true"
    ports:
      - "443:443"
      - "443:443/udp"
```

Hosts with a certificate then get `listen 443 quic` and an `Alt-Svc: h3=":443"`
header (set with `more_set_headers`, so it also survives locations with their own
`add_header`, e.g. HSTS). The default HTTPS server owns `reuseport`. The prepare
script `55-http3.sh` switches existing configs when the variable changes. UDP 443
must also be allowed by the firewall in front of the host. Own server blocks in
`/data/nginx/custom/` need `listen 443 quic;` and the header themselves.
