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
