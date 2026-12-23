# Benutzerhandbuch: Nginx Proxy Manager, Zeiler-Technik-Ausgabe

Stand: 2026-12-23, Version `2.17.1-acme`

Der Nginx Proxy Manager (kurz NPM) nimmt Aufrufe von Webseiten entgegen und leitet sie an den richtigen Server weiter. Er
besorgt dafür Zertifikate, damit die Verbindung verschlüsselt ist, und erneuert sie selbstständig.

Die Beschriftungen in diesem Handbuch stammen aus der deutschen Oberfläche. Einzelne Begriffe sind dort nicht übersetzt
und deshalb auch hier englisch.

## Inhalt

1. [Anmelden](#1-anmelden)
2. [Aufbau der Oberfläche](#2-aufbau-der-oberfläche)
3. [Eine Webseite weiterleiten (Proxy Host)](#3-eine-webseite-weiterleiten-proxy-host)
4. [Weitere Host-Arten](#4-weitere-host-arten)
5. [Zertifikate](#5-zertifikate)
6. [Eigene ACME-Server](#6-eigene-acme-server)
7. [Zugriff einschränken](#7-zugriff-einschränken)
8. [Benutzer und Rechte](#8-benutzer-und-rechte)
9. [Protokolle und Logs](#9-protokolle-und-logs)
10. [Einstellungen](#10-einstellungen)
11. [Betrieb des Containers](#11-betrieb-des-containers)
12. [Meldungen und Abhilfe](#12-meldungen-und-abhilfe)

## 1. Anmelden

Die Verwaltung läuft auf Port 81: `http://<host>:81`.

- **Erster Start:** Die Seite „Willkommen!“ fragt Name, E-Mail-Adresse und Passwort ab. Damit entsteht das
  Administratorkonto. Sind beim Start des Containers `INITIAL_ADMIN_EMAIL` und `INITIAL_ADMIN_PASSWORD` gesetzt, entfällt
  dieser Schritt.
- **Danach:** E-Mail-Adresse und Passwort eingeben. Ist die Zwei-Faktor-Authentifizierung aktiv, folgt der Code aus der
  Authenticator-App.

Im Benutzermenü oben rechts stehen „Profil bearbeiten“, „Passwort ändern“, „Zwei-Faktor-Auth“ und „Ausloggen“. Beim
Einschalten der Zwei-Faktor-Authentifizierung zeigt NPM Backup-Codes an. Sie sicher aufbewahren: Jeder Code gilt einmal und
ersetzt den Code der App, falls das Telefon fehlt.

## 2. Aufbau der Oberfläche

| Menüpunkt | Inhalt | Sichtbar für |
|---|---|---|
| Dashboard | Anzahl der Hosts je Art | alle |
| Hosts | Proxy Hosts, Redirection Hosts, Streams, 404 Hosts | je nach Recht |
| Zugriffslisten | Zugriff nach Adresse oder Passwort beschränken | je nach Recht |
| Zertifikate | Zertifikate anfordern, hochladen, erneuern, herunterladen | je nach Recht |
| Benutzer | Konten und Rechte | Administratoren |
| Protokolle | Wer hat was geändert | Administratoren |
| Logs | Technische Meldungen von System, Let's Encrypt und Hosts | Administratoren |
| Einstellungen | Standardseite und ACME-Server | Administratoren |

## 3. Eine Webseite weiterleiten (Proxy Host)

Voraussetzung: Der Name der Webseite zeigt im DNS auf den NPM-Host.

1. **Hosts → Proxy Hosts** öffnen und einen Proxy Host hinzufügen.
2. Reiter **Details**:
   - **Domain Names:** ein oder mehrere Namen
   - **Schema:** wie NPM den Zielserver anspricht, `http` oder `https`
   - **Forward Hostname / IP** und **Forward Port:** der Zielserver
   - **Zugriffsliste:** bei Bedarf, siehe [Abschnitt 7](#7-zugriff-einschränken)
   - **Optionen:** „Cache Assets“, „Gängige Exploits blockieren“, „Websockets Support“
3. Reiter **Benutzerdefinierte Pfade** nur ausfüllen, wenn einzelne Pfade an einen anderen Server gehen sollen.
4. Reiter **SSL**: ein vorhandenes Zertifikat wählen oder ein neues anfordern, siehe [Abschnitt 5](#5-zertifikate).
   - **Erzwinge SSL** leitet unverschlüsselte Aufrufe um.
   - **HTTP/2 Support** beschleunigt die Übertragung.
   - **HSTS aktiviert** weist Browser an, künftig nur noch verschlüsselt zuzugreifen. Erst einschalten, wenn HTTPS
     dauerhaft funktioniert.
5. **Speichern**.

Der Reiter mit dem Zahnrad für eine eigene Nginx-Konfiguration richtet sich an Fachleute. Ein Fehler darin kann den Host
unerreichbar machen.

In der Liste lässt sich jeder Host bearbeiten, aktivieren, deaktivieren und löschen. **Logs** zeigt die Zugriffe und Fehler
dieses Hosts.

## 4. Weitere Host-Arten

| Art | Zweck | Besondere Felder |
|---|---|---|
| Redirection Host | leitet Besucher auf eine andere Adresse um | „Forward Domain“, „HTTP Code“, „Pfad beibehalten“ |
| Stream | leitet TCP- oder UDP-Verkehr weiter, etwa SSH | „Incoming Port“, „Forward Host“, „Forward Port“, „Protokolle“ |
| 404 Host | zeigt eine Fehlerseite für eine stillgelegte Adresse | nur Domains und SSL |

Der Eingangsport eines Streams muss zusätzlich in der `docker-compose.yml` freigegeben sein.

## 5. Zertifikate

### Welche Art passt?

| Weg | Wann | Voraussetzung |
|---|---|---|
| über HTTP | üblicher Fall | Der Name zeigt auf NPM; der Aussteller erreicht dort Port 80. Keine Platzhalter (`*.example.com`). |
| über DNS | NPM ist für den Aussteller nicht erreichbar, oder ein Platzhalter wird gebraucht | Zugangsdaten zum DNS-Anbieter. Ob Platzhalter erlaubt sind, entscheidet der Aussteller. |
| Benutzerdefiniertes Zertifikat | Zertifikat und Schlüssel liegen als Datei vor | Schlüssel ohne Passwort. NPM erneuert dieses Zertifikat nicht. |

Neben Let's Encrypt erscheinen alle eingerichteten [eigenen ACME-Server](#6-eigene-acme-server).

### Auf der Zertifikatsseite anfordern

1. **Zertifikate** öffnen und das Menü zum Hinzufügen aufklappen.
2. „Let's Encrypt via HTTP“ oder „Let's Encrypt via DNS“ wählen, bei einem eigenen Server „*Name* über HTTP“ oder „*Name* über
   DNS“.
3. Domains eintragen und den **Schlüsseltyp** wählen. Beim Weg über DNS zusätzlich den **DNS Provider** und den Inhalt der
   Anmeldedaten-Datei angeben. Diese Zugangsdaten speichert NPM unverschlüsselt.
4. Bei Let's Encrypt über HTTP prüft **Test** vorab die Erreichbarkeit aus dem Internet. Bei eigenen Servern fehlt die
   Schaltfläche, weil der Prüfdienst interne Hosts nicht erreicht.
5. **Speichern**. Die Ausstellung kann einige Minuten dauern.

### Direkt im Host anfordern

Im Reiter **SSL** eines Hosts unter **SSL-Zertifikate** „Anfordern eines neuen Zertifikates“ (Let's Encrypt) oder „Neues
Zertifikat von *Name* anfordern“ wählen. Beim Speichern stellt NPM das Zertifikat aus und ordnet es dem Host zu. Für den Weg
über DNS „Nutze DNS Challenge“ einschalten.

### Erneuerung

NPM prüft stündlich und erneuert ein Zertifikat, sobald weniger als ein Drittel seiner Laufzeit übrig ist:

| Laufzeit | Erneuerung ab |
|---|---|
| 90 Tage | 30 Tage vor Ablauf |
| 30 Tage | 10 Tage vor Ablauf |

Sofort erneuern: im Menü des Zertifikats **Erneuern** wählen. Die Laufzeit legt der Aussteller fest.

### Herunterladen und löschen

**Herunterladen** liefert Zertifikat und Schlüssel als ZIP-Datei. **Löschen** geht erst, wenn kein Host das Zertifikat mehr
verwendet. Ausgestellte Zertifikate werden beim Löschen auch beim Aussteller widerrufen.

## 6. Eigene ACME-Server

Ein ACME-Server stellt Zertifikate automatisch aus. Neben Let's Encrypt lassen sich weitere eintragen, zum Beispiel eine
interne Zertifizierungsstelle. Anlegen und ändern dürfen das nur Administratoren. Verwenden dürfen ihn alle mit dem Recht,
Zertifikate zu verwalten.

### Anlegen

1. **Einstellungen → ACME-Server** öffnen und „ACME-Server hinzufügen“ wählen.
2. Felder ausfüllen:

   | Feld | Bedeutung |
   |---|---|
   | Name | erscheint im Menü und als Aussteller |
   | ACME-Directory-URL | Adresse des Servers, nur `https`, zum Beispiel `https://ca.example.com/acme/directory` |
   | EAB-Key-ID, EAB-HMAC-Schlüssel | Zugangsdaten, falls der Server sie verlangt. Der Betreiber der Zertifizierungsstelle gibt sie aus. |
   | Vertrauenswürdige Root-CA (PEM) | nötig, wenn der ACME-Server selbst ein Zertifikat einer internen Stelle nutzt |

3. **Verbindung testen**. Erwartet wird „Directory erreichbar, newAccount, newNonce und newOrder vorhanden.“ Der Test meldet
   auch, ob der Server EAB verlangt. Die EAB-Zugangsdaten selbst prüft erst die erste Ausstellung.
4. **Speichern**.

### Ändern und löschen

- Der HMAC-Schlüssel wird nie wieder angezeigt. Ein leeres Feld lässt ihn unverändert, „Gespeicherten EAB-HMAC-Schlüssel
  entfernen“ löscht ihn.
- Ein Server lässt sich erst löschen, wenn ihn kein Zertifikat mehr verwendet. Die Spalte „Zertifikate“ zeigt die Anzahl.
- Neue EAB-Daten wirken erst für ein neues ACME-Konto, siehe [Abschnitt 12](#12-meldungen-und-abhilfe).
- Nicht zwei Einträge mit derselben Directory-URL anlegen. Beide würden sich ein Konto teilen.

## 7. Zugriff einschränken

Eine **Zugriffsliste** schützt Proxy Hosts mit Benutzername und Passwort („Genehmigungen“) oder nach Adresse („Regeln“).

1. **Zugriffslisten** öffnen, Liste hinzufügen, Namen vergeben.
2. Genehmigungen, Regeln oder beides eintragen. Regeln gelten von oben nach unten; am Ende wird alles Übrige abgelehnt.
3. „Satisfy Any“ einschalten, wenn eines von beidem genügen soll. Sonst müssen Adresse und Passwort stimmen.
4. Die Liste im Proxy Host unter „Zugriffsliste“ auswählen.

Meldet sich die Anwendung hinter dem Host selbst über den `Authorization`-Header an, stört die Passwortabfrage deren
Anmeldung. In diesem Fall nur Adressregeln verwenden.

## 8. Benutzer und Rechte

Nur Administratoren verwalten Benutzer. Über **Berechtigungen** erhält jedes Konto je Bereich eine Stufe: „Verwalten“, „Nur
anzeigen“ oder „Versteckt“. „Objektsichtbarkeit“ legt fest, ob das Konto alle oder nur selbst erstellte Elemente sieht.

Weitere Aktionen je Konto: „Bearbeiten“, „Passwort setzen“, „Einloggen als …“ und „Löschen“. Ein Konto mit der Option
„Deaktiviert“ kann sich nicht anmelden.

## 9. Protokolle und Logs

- **Protokolle** listet Änderungen mit Person, Zeitpunkt und Einzelheiten.
- **Logs** zeigt die neuesten Zeilen aus den Quellen „System“, „Let's Encrypt“ und den einzelnen Hosts, mit Suche,
  „Aktualisieren“ und „Herunterladen“. Unter „Let's Encrypt“ stehen auch die Ausstellungen eigener ACME-Server.

## 10. Einstellungen

- **Standardseite:** was NPM bei unbekannten Namen zeigt: „Willkommensseite“, „404 Page“, „No Response (444)“, „Weiterleitung“
  oder „Benutzerdefinierte HTML“.
- **ACME-Server:** siehe [Abschnitt 6](#6-eigene-acme-server).

## 11. Betrieb des Containers

### Installieren

Eine `docker-compose.yml` steht im [Schnellstart](../../.github/README.md#schnellstart). Sie nutzt eine SQLite-Datenbank in
`./data`. MySQL, MariaDB und PostgreSQL sowie weitere Umgebungsvariablen beschreibt die Dokumentation des Originals:
[Setup](../src/setup/index.md) und [Advanced Configuration](../src/advanced-config/index.md).

Von einem bestehenden Original-NPM umsteigen: zuerst sichern, dann nur die Zeile `image:` ändern. Daten und Volumes bleiben.

> `LE_SERVER` und `REQUESTS_CA_BUNDLE` nicht setzen: Sie würden auch Let's Encrypt umleiten beziehungsweise dessen
> Zertifikatsprüfung ändern.

### HTTP/3 einschalten

```yaml
    environment:
      ENABLE_HTTP3: "true"
    ports:
      - "443:443"
      - "443:443/udp"
```

1. UDP 443 auch in der Firewall vor dem Host freigeben.
2. Container neu erstellen: `docker compose up -d`.
3. Hosts, die noch mit dem Original-Image gespeichert wurden, kennen die HTTP/3-Zeilen nicht. Sie einmal öffnen und
   speichern oder alle Konfigurationen neu erzeugen und Nginx neu laden:

   ```bash
   docker compose exec npm node scripts/regenerate-config --yes
   docker compose exec npm nginx -s reload
   ```

4. Prüfen: `curl -sI https://<domain>/ | grep -i alt-svc` zeigt `h3=":443"`.

HTTP/3 gilt für Proxy Hosts, Redirection Hosts und 404 Hosts mit Zertifikat, nicht für Streams. Ausschalten: Variable
entfernen und den Container neu erstellen. Zugelassene Werte sind `true`, `on`, `1` und `yes`.

### Sichern

Container anhalten, `./data` und `./letsencrypt` kopieren, wieder starten. `data` enthält Datenbank, Host-Konfigurationen und
eigene Zertifikate, `letsencrypt` die ausgestellten Zertifikate samt privaten Schlüsseln und ACME-Konten. Beides enthält
Geheimnisse und gehört an einen geschützten Ort. Eine externe Datenbank gesondert sichern.

### Aktualisieren

1. Sichern.
2. In der `docker-compose.yml` die neue Version eintragen (`…:<version>-acme`).
3. `docker compose pull && docker compose up -d`
4. In den Logs prüfen, dass der Start ohne Fehler durchläuft, und eine Webseite aufrufen.

> **Nicht zum Original-Image zurückwechseln**, solange Zertifikate eigener ACME-Server in Gebrauch sind. Das Original kennt
> deren hinterlegte Root-CA nicht; die Erneuerung über eine interne Zertifizierungsstelle schlägt dann fehl.

## 12. Meldungen und Abhilfe

Einzelheiten zu fehlgeschlagenen Ausstellungen: **Logs → Let's Encrypt** oder

```bash
docker compose exec npm tail -n 100 /data/logs/letsencrypt.log
```

| Meldung oder Bild | Ursache | Abhilfe |
|---|---|---|
| „Das ACME-Directory konnte nicht geladen werden.“ mit Zertifikatsfehler | Root-CA fehlt oder ist falsch | richtige Root-CA als PEM eintragen |
| „No answer within 10 seconds“ | Server nicht erreichbar | Adresse, Firewall und DNS prüfen |
| „The URL did not return an ACME directory …“ | falsche Adresse | Directory-URL prüfen, nicht nur den Hostnamen eintragen |
| „Der Server verlangt External Account Binding (EAB), aber EAB-Key-ID oder HMAC-Schlüssel fehlen.“ | Zugangsdaten unvollständig | beide EAB-Felder ausfüllen |
| „Certbot failed: …“ beim Weg über HTTP | Aussteller erreicht Port 80 nicht oder löst den Namen anders auf | vom Aussteller aus `http://<domain>/.well-known/acme-challenge/test` aufrufen; eine 404-Antwort von NPM ist in Ordnung |
| „Certbot failed: …“ beim Weg über DNS | falsche Zugangsdaten oder Eintrag noch nicht verteilt | Zugangsdaten prüfen, „Wartezeit in Sekunden“ erhöhen |
| `rejectedIdentifier` | Aussteller erlaubt diesen Namen nicht | beim Betreiber der Zertifizierungsstelle freigeben lassen |
| „Certificate is in use by …“ | ein Host verwendet das Zertifikat noch | dem Host zuerst ein anderes Zertifikat geben |
| „ACME server … is still used by …“ | es gibt noch Zertifikate dieses Servers | diese Zertifikate zuerst löschen |
| „The ACME server this certificate was issued from … no longer exists“ | der Server fehlt in der Datenbank | Zertifikat über einen vorhandenen Server neu anfordern |
| „Too many login attempts. Please try again in 1 minute.“ | zu viele falsche Anmeldungen | eine Minute warten |
| Browser meldet unbekannten Aussteller | Root-CA fehlt auf dem Gerät | Root-CA der internen Stelle auf dem Gerät installieren |
| HTTP/3 wird nicht genutzt | UDP 443 gesperrt oder Host nicht neu erzeugt | Schritte unter [HTTP/3 einschalten](#http3-einschalten) prüfen |

**Neue EAB-Zugangsdaten wirken nicht:** Certbot meldet sich je ACME-Server einmal an und nutzt dieses Konto weiter. Das alte
Konto entfernen, danach das Zertifikat neu anfordern:

```bash
docker compose exec npm ls /etc/letsencrypt/accounts/
docker compose exec npm rm -r /etc/letsencrypt/accounts/<acme-host>/
```

Nur das Verzeichnis des betroffenen Servers löschen. Die übrigen gehören zu anderen Ausstellern, etwa Let's Encrypt.
