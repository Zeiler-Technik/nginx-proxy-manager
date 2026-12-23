# Zeiler-Technik build of Nginx Proxy Manager

This fork adds **custom ACME servers** (e.g. an internal PKI) next to Let's Encrypt and
opt-in **HTTP/3 (QUIC)**. Neither feature is part of upstream, so images are built here.

Full documentation (German): [user handbook](docs/zeiler/benutzerhandbuch.md),
[developer handbook](docs/zeiler/entwicklerhandbuch.md).

| Branch / tag | Purpose |
|---|---|
| `zeiler` (default) | upstream `develop` + our features, CI/release workflows, end-to-end test and docs |
| `release/vX.Y.Z-acme`, tag `vX.Y.Z-acme` | Zeiler commits applied onto upstream release `vX.Y.Z` |

Image: `ghcr.io/zeiler-technik/nginx-proxy-manager:<version>-acme` (and `latest-acme`), `linux/amd64` only.

Merge pull requests into `zeiler` by squash or rebase, never with a merge commit: the release
workflow cherry-picks our commits onto the upstream tag and stops at merge commits.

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
script `55-http3.sh` switches existing configs when the variable changes. Hosts last saved
with the upstream image lack these lines: save them once or run
`node scripts/regenerate-config --yes` in the container, then `nginx -s reload`. UDP 443
must also be allowed by the firewall in front of the host. Own server blocks in
`/data/nginx/custom/` need `listen 443 quic;` and the header themselves.
