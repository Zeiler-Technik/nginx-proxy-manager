# Nginx Proxy Manager, Zeiler-Technik-Ausgabe

Fork des [Nginx Proxy Manager](https://github.com/NginxProxyManager/nginx-proxy-manager) (MIT-Lizenz). Er ergänzt das
Original um zwei Funktionen:

- **Eigene ACME-Server** neben Let's Encrypt, zum Beispiel eine interne Zertifizierungsstelle
- **HTTP/3 (QUIC)**, abgeschaltet, bis `ENABLE_HTTP3` gesetzt wird

Alles andere entspricht dem Original.

| Dokument | Für wen |
|---|---|
| [Benutzerhandbuch](../docs/zeiler/benutzerhandbuch.md) | Personen, die Hosts und Zertifikate in der Oberfläche verwalten oder den Container betreiben |
| [Entwicklerhandbuch](../docs/zeiler/entwicklerhandbuch.md) | Personen, die den Fork pflegen, testen und veröffentlichen |
| [ZEILER.md](../ZEILER.md) | Kurzfassung: Branches, Image, HTTP/3 (englisch) |
| [README des Originals](../README.md) | Projektbeschreibung des Nginx Proxy Managers (englisch) |

## Schnellstart

```yaml
services:
  npm:
    image: ghcr.io/zeiler-technik/nginx-proxy-manager:2.17.1-acme
    restart: unless-stopped
    ports:
      - "80:80"
      - "81:81"
      - "443:443"
    volumes:
      - ./data:/data
      - ./letsencrypt:/etc/letsencrypt
```

```bash
docker compose up -d
```

Danach `http://<host>:81` öffnen und das Administratorkonto anlegen. Das Image gibt es nur für `linux/amd64`. Verfügbare
Versionen stehen unter [Releases](https://github.com/Zeiler-Technik/nginx-proxy-manager/releases).
