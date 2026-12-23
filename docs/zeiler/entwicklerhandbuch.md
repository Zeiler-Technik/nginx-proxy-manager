# Entwicklerhandbuch: Nginx Proxy Manager, Zeiler-Technik-Ausgabe

Stand: 2026-12-23

Dieses Handbuch beschreibt nur, was der Fork anders macht. Den Aufbau des Originals und dessen Regeln beschreibt
[AGENTS.md](../../AGENTS.md).

> **Dieses Repository ist öffentlich.** Keine internen Hostnamen, IP-Adressen, Zugangsdaten oder Zertifikate einchecken, auch
> nicht in Tests und Dokumentation.

## 1. Abweichungen von AGENTS.md

`AGENTS.md` stammt vom Original und bleibt unverändert, damit Übernahmen konfliktfrei bleiben. Für den Fork gilt statt
dessen:

| Thema | Original | Fork |
|---|---|---|
| Standard-Branch | `develop` | `zeiler` |
| CI | Jenkins, keine GitHub Actions | GitHub Actions, Workflows mit dem Präfix `zeiler-` |
| Image | `jc21/nginx-proxy-manager`, amd64 und arm64 | `ghcr.io/zeiler-technik/nginx-proxy-manager`, nur amd64 |
| Tests | Cypress | zusätzlich `test/zeiler-acme-e2e` |

## 2. Branches und Tags

| Name | Zweck |
|---|---|
| `zeiler` | Standard-Branch: Stand von `develop` des Originals plus unsere Commits |
| `release/vX.Y.Z-acme` | vom Release-Workflow erzeugt: unsere Commits auf dem Original-Tag `vX.Y.Z`. Wird bei jedem Lauf überschrieben, nie von Hand ändern. |
| Tag `vX.Y.Z-acme` | veröffentlichter Stand, dazu ein GitHub-Release |
| übrige Branches | vom Original übernommen, werden hier nicht gepflegt |

**Pull Requests nach `zeiler` per Squash oder Rebase übernehmen, nicht als Merge-Commit.** Der Release-Workflow überträgt
`merge-base..zeiler` mit `git cherry-pick`; an einem Merge-Commit bricht das ab.

Unsere Änderungen möglichst in eigene Dateien legen. Jede geänderte Datei des Originals kann beim nächsten Release zum
Konflikt führen.

## 3. Eigene ACME-Server

### Ablauf

1. Ein Administrator legt einen Server an. Er steht in der Tabelle `acme_server`.
2. Beim Anfordern eines Zertifikats trägt die Oberfläche `meta.acme_server_id` ein. Der `provider` bleibt `letsencrypt`, weil
   auch diese Zertifikate mit Certbot verwaltet werden. Ohne diese Angabe gilt unverändert Let's Encrypt.
3. `getAdditionalCertbotArgs()` lädt den Server und ergänzt den Certbot-Aufruf um `--server <Directory-URL>`. Bei der
   Ausstellung (`certonly`) kommen `--eab-kid=…` und `--eab-hmac-key=…` hinzu.
4. Hat der Server eine eigene Root-CA, schreibt das Backend sie nach `/data/acme-servers/server-<id>.pem` und setzt
   `REQUESTS_CA_BUNDLE` nur für diesen einen Certbot-Prozess.

`LE_SERVER` und `LE_STAGING` gelten nur für Zertifikate ohne eigenen ACME-Server.

### Dateien

| Datei | Inhalt |
|---|---|
| `backend/internal/acme-server.js` | Anlegen, Ändern, Löschen, Verbindungstest, CA-Datei |
| `backend/lib/acme-server-helpers.js` | reine Funktionen: URL- und PEM-Prüfung, Certbot-Argumente, Maskierung, `shouldRenew()` |
| `backend/internal/certificate.js` | Auswahl des Servers, Erneuerung nach Restlaufzeit |
| `backend/internal/host.js` | `takeAcmeServerId()`: Server-Auswahl aus einer Host-Anfrage lösen |
| `backend/routes/nginx/acme_servers.js` | API-Routen |
| `backend/schema/paths/nginx/acme-servers/`, `backend/schema/components/acme-server-*.json` | OpenAPI-Schema |
| `backend/lib/access/acme_servers-*.json` | Rechte |
| `backend/migrations/20261220120000_acme_server.js` | Tabelle `acme_server` |
| `frontend/src/pages/Settings/AcmeServers.tsx`, `frontend/src/modals/AcmeServerModal.tsx` | Verwaltung |
| `frontend/src/pages/Certificates/AddCertificateMenu.tsx`, `frontend/src/components/Form/SSLCertificateField.tsx` | Auswahl beim Anfordern |

### Tabelle `acme_server`

| Spalte | Bedeutung |
|---|---|
| `id`, `created_on`, `modified_on`, `is_deleted`, `meta` | wie bei den übrigen Tabellen; gelöscht wird nur mit `is_deleted = 1` |
| `name` | Anzeigename, höchstens 100 Zeichen |
| `directory_url` | nur `https`, ohne Zugangsdaten, höchstens 255 Zeichen |
| `eab_kid` | EAB-Key-ID, optional |
| `eab_hmac_key` | EAB-HMAC-Schlüssel, optional. **Liegt im Klartext in der Datenbank.** |
| `ca_bundle` | Root-CA als PEM, optional |

### API

Alle Pfade unter `/api`, Anmeldung mit Bearer-Token wie bei der übrigen API.

| Methode und Pfad | Recht | Zweck |
|---|---|---|
| `GET /nginx/acme-servers` | Administrator oder Zertifikate „Nur anzeigen“ | auflisten |
| `POST /nginx/acme-servers` | Administrator | anlegen; Pflicht: `name`, `directory_url` |
| `POST /nginx/acme-servers/test` | Administrator | Directory abrufen; antwortet auch bei Fehlschlag mit 200 und `ok: false` |
| `GET /nginx/acme-servers/{id}` | Administrator oder Zertifikate „Nur anzeigen“ | einzelner Server |
| `PUT /nginx/acme-servers/{id}` | Administrator | ändern; ausgelassene Felder bleiben, ein leerer `eab_hmac_key` löscht den Schlüssel |
| `DELETE /nginx/acme-servers/{id}` | Administrator | löschen; 400, solange Zertifikate den Server verwenden |

Zertifikat über einen eigenen Server anfordern:

```bash
curl -X POST http://127.0.0.1:81/api/nginx/certificates \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"provider":"letsencrypt","domain_names":["app.example.com"],
       "meta":{"acme_server_id":1,"key_type":"ecdsa","dns_challenge":false}}'
```

Bei Hosts steht `acme_server_id` ebenso in `meta`, zusammen mit `"certificate_id": "new"`. Der Wert wird nur für diese eine
Anforderung verwendet und nicht am Host gespeichert.

### Umgang mit Geheimnissen

- Die API liefert den HMAC-Schlüssel nie zurück, nur `has_eab_hmac_key`.
- Protokollierte Certbot-Aufrufe und Fehlermeldungen werden maskiert. Der End-to-End-Test prüft das.
- EAB-Werte immer als `--option=wert` übergeben: Ein Schlüssel darf mit `-` beginnen, und Certbot hielte ihn sonst für eine
  Option.
- Der Verbindungstest gibt nur den Text echter ACME-Fehlerdokumente (`application/problem+json`) weiter, keine beliebigen
  Antworten.

### Erneuerung

Der Zeitgeber läuft stündlich. Erneuert wird, sobald weniger als ein Drittel der Laufzeit übrig ist. Die Daten stehen in
`meta.letsencrypt_certificate.dates`; fehlen sie, liest das Backend sie aus der Zertifikatsdatei und speichert sie. Sind
keine Daten lesbar, gelten 30 Tage vor `expires_on`.

## 4. HTTP/3

| Datei | Aufgabe |
|---|---|
| `backend/lib/http3.js` | liest `ENABLE_HTTP3` (`true`, `on`, `1`, `yes`) |
| `backend/templates/_listen.conf` | schreibt `listen 443 quic` und den Header `Alt-Svc`, bei abgeschaltetem HTTP/3 auskommentiert |
| `docker/rootfs/etc/nginx/conf.d/default.conf` | Standard-Server mit `reuseport`; das darf je Adresse nur einmal vorkommen |
| `docker/rootfs/etc/s6-overlay/s6-rc.d/prepare/55-http3.sh` | schaltet beim Start die Zeilen in allen vorhandenen Konfigurationen um |

- Das Startskript kann nur Zeilen umschalten, die es gibt. Konfigurationen aus dem Original-Image müssen einmal neu erzeugt
  werden (`node scripts/regenerate-config --yes` im Container, danach `nginx -s reload`).
- `Alt-Svc` wird mit `more_set_headers` gesetzt. `add_header` ginge in Pfaden verloren, die eigene Header setzen, etwa HSTS.
- `55-http3.sh` läuft nach `50-ipv6.sh`. Bei `DISABLE_IPV6` bleiben die IPv6-Zeilen aus.
- Eigene Server-Blöcke in `/data/nginx/custom/` brauchen `listen 443 quic;` und den Header selbst.
- Streams verwenden `_listen.conf` nicht und erhalten kein HTTP/3.

## 5. Entwickeln und testen

Voraussetzungen: Docker, Node.js und Yarn. Die CI nutzt den Container `nginxproxymanager/nginx-full:certbot-node`.

```bash
# Backend
cd backend
yarn install --frozen-lockfile
yarn lint .
node --test test/*.test.js
yarn validate-schema          # nach Änderungen am API-Schema

# Frontend
cd ../frontend
yarn install --frozen-lockfile
yarn lint
yarn locale-compile
yarn vitest run
yarn build                    # Typprüfung und frontend/dist
```

Image bauen und End-to-End-Test ausführen. `frontend/dist` muss vorher gebaut sein:

```bash
docker build -f docker/Dockerfile -t npm-acme:local \
  --build-arg TARGETPLATFORM=linux/amd64 --build-arg BUILDPLATFORM=linux/amd64 \
  --build-arg BUILD_VERSION=local .
python3 test/host-header-smoke.py npm-acme:local
bash test/zeiler-acme-e2e/run.sh npm-acme:local
```

`run.sh` benötigt `docker compose`, `curl`, `jq` und `openssl`. Es startet NPM neben Pebble, einem ACME-Testserver mit EAB und
privater Root-CA, und prüft Anlegen, Verbindungstest, Ausstellung, Zuordnung zum Host, HTTP/3, Erneuerung, Löschsperre und
Maskierung. Der API-Port lässt sich mit `E2E_API_PORT` ändern (Standard 18181).

Die vollständige Entwicklungsumgebung des Originals startet `./scripts/start-dev` (Oberfläche auf Port 3081).

Neue Texte der Oberfläche gehören in `frontend/src/locale/src/en.json` und `de.json`. Die Texte unserer Funktion gibt es
außerdem in `et`, `pt-br` und `vi`.

## 6. CI und Release

| Workflow | Auslöser | Inhalt |
|---|---|---|
| `zeiler-ci.yml` | Push auf `zeiler`, `feat/**`, `release/**`; Pull Requests; manuell; Aufruf durch den Release | Lint, Tests, Image-Bau, Smoke-Test, End-to-End-Test |
| `zeiler-release.yml` | täglich 04:17 UTC; manuell | neues Original-Release nachbauen und veröffentlichen |

Ablauf eines Releases:

1. Neuestes Original-Release ermitteln. Gibt es den Tag `vX.Y.Z-acme` schon, endet der Lauf erfolgreich ohne Bau.
2. Unsere Commits auf den Original-Tag übertragen, Branch `release/vX.Y.Z-acme` pushen.
3. `zeiler-ci.yml` für diesen Branch ausführen.
4. Image als `<version>-acme` und `latest-acme` nach GHCR laden, Tag setzen, GitHub-Release anlegen.

Bei einem Konflikt oder fehlgeschlagenen Test wird nichts veröffentlicht. Einzige Ausnahme: Sprachdateien, die es im
Original-Release noch nicht gibt, entfernt der Workflow selbst.

**Eigene Änderungen ohne neues Original-Release veröffentlichen:** Workflow „Zeiler Release“ manuell mit `force` starten. Das
überschreibt Image und Tag gleichen Namens. Auf Servern danach `docker compose pull` ausführen, weil sich die
Versionsnummer nicht ändert.

**Konflikt beheben:** `zeiler` auf den neuen Stand von `develop` des Originals umsetzen (Rebase), Tests ausführen, nach Abstimmung
pushen und den Release-Workflow manuell starten.

```bash
git remote add upstream https://github.com/NginxProxyManager/nginx-proxy-manager.git
git fetch upstream develop
git log --oneline "$(git merge-base zeiler upstream/develop)"..zeiler   # unsere Commits
```

## 7. Anbindung einer eigenen Zertifizierungsstelle

Der ACME-Server muss RFC 8555 umsetzen und beim Weg über HTTP Port 80 des NPM-Hosts erreichen. Beim Weg über DNS muss er den
Eintrag `_acme-challenge` über seine DNS-Server auflösen können. Welche Namen, Laufzeiten und Platzhalter erlaubt sind,
bestimmt allein der ACME-Server.
