# NENNBOX Community mit Docker betreiben

Diese Anleitung richtet eine Community-Installation für **einen Verein** auf einem
Server ein: fertige Images, PostgreSQL, API, Worker und Caddy mit automatischem
HTTPS. Node.js, npm, ein eigener Mailserver und ein Cloud-Konto sind nicht nötig.
Für einen lokalen Test mit Mailpit und Quellcode-Build verwende stattdessen den
[lokalen Stack](local-stack.md).

## Voraussetzungen

- Ein Linux-Server mit Docker Engine und **Compose v2**, Bash, Git und freiem
  Speicher für Datenbank, Uploads und Backups. Als Planungsstart für einen kleinen
  Verein eignen sich 2 CPU-Kerne, 2 GB RAM und 20 GB Speicher; der tatsächliche
  Bedarf hängt vor allem von Uploads und Datenmenge ab.
- Eine Domain, etwa `nennbox.verein.example`. Ihr DNS-A-Eintrag zeigt auf die
  öffentliche IPv4-Adresse des Servers; ein vorhandener AAAA-Eintrag muss auf
  dessen erreichbare IPv6-Adresse zeigen.
- Eingehendes TCP **80 und 443**, optional UDP 443 für HTTP/3; ausgehender Zugriff
  auf die Image-Registry, Zertifikatsdienste und den SMTP-Anbieter.
  Keine anderen Dienste dürfen die beiden TCP-Ports belegen.
- Ein externer SMTP-Zugang mit freigegebener Absenderadresse. Login-Codes,
  Einladungen und Nennbestätigungen brauchen echte Mailzustellung.

Prüfe `docker compose version` und `docker info`. Die Befehle unten laufen auf dem
Server als Benutzer mit Docker-Zugriff, immer im selben Installationsverzeichnis.
Bei einer bereits vorhandenen Reverse-Proxy-Installation ist die Port-/TLS-
Integration separat zu planen; nur die Host-Ports zu ändern macht eine öffentliche
HTTPS-Adresse noch nicht erreichbar.

## 1. Dateien und Konfiguration

```bash
git clone https://github.com/vinzenzgeisler/nennbox.git
cd nennbox
cp .env.example .env
chmod 600 .env
```

Bearbeite `.env` mit einem Editor. Setze außerdem `NENNBOX_VERSION` auf einen veröffentlichten Release-Tag (zum Beispiel `1.0.0`, sobald veröffentlicht). Die Pflichtblöcke sind:

```dotenv
NENNBOX_DOMAIN=nennbox.verein.example
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=dein-smtp-benutzer
SMTP_PASSWORD='dein-smtp-passwort'
SMTP_FROM=anmeldung@verein.example
```

Verwende die Daten deines Anbieters; für Port 465 gilt `SMTP_SECURE=true`.
Die Domain steht **ohne** `https://` und ohne Pfad in der Datei. Einfache
Anführungszeichen verhindern bei Passwörtern insbesondere die Compose-Auswertung
von `$`; die Regeln des Compose-`.env`-Formats gelten weiterhin.

Compose verlangt `NENNBOX_VERSION` ausdrücklich und lädt beide Images mit diesem Tag:

- `ghcr.io/vinzenzgeisler/nennbox` (API, Worker und Betriebsbefehle)
- `ghcr.io/vinzenzgeisler/nennbox-web` (Web-App und Caddy)

Für reproduzierbare Starts und Updates setze `NENNBOX_VERSION` in `.env` auf einen **tatsächlich
veröffentlichten, in beiden Images vorhandenen** Release-Tag. Ohne Version bricht Compose ab; es gibt keinen `latest`-Fallback.
Nutze Compose-Datei und `deploy/` aus dem dazugehörigen Quellstand.
Weitere Einstellungen: [Konfigurationsreferenz](configuration.md),
[Online-Zahlungen mit Stripe](stripe-payments.md).

## 2. Starten

```bash
docker compose pull
docker compose up -d
docker compose ps -a
```

Beim ersten Start erzeugt `init` die Geheimnisse im Datenvolume, PostgreSQL startet,
`migrate` führt ausstehende Datenbankmigrationen aus, dann starten API, Worker und
Caddy. Caddy stellt Zertifikate aus und leitet HTTP auf HTTPS um. Das kann beim
ersten Mal einige Minuten dauern.

Erwartet: `postgres`, `api`, `worker` und `caddy` laufen und werden gesund;
`init` und `migrate` enden erfolgreich mit Code 0. Das ist bei diesen beiden
Einmaldiensten normal. Mailpit startet ohne das Entwicklungsprofil **nicht**
(für Mailpit gilt `SMTP_ALLOW_INSECURE=true`, siehe
[Konfigurationsreferenz](configuration.md#mail)).
PostgreSQL und API veröffentlichen keine eigenen Host-Ports.

Prüfe im Browser `https://nennbox.verein.example/health` und anschließend
`https://nennbox.verein.example/app`. Bei Problemen:
[Fehlerbehebung](troubleshooting.md).

## 3. Ersten Administrator und Verein einrichten

Den Einrichtungslink erhältst du mit:

```bash
docker compose exec api node deploy/nennbox-cli.mjs setup-link
```

Öffne den ausgegebenen Link **privat** im Browser. Er enthält den Einrichtungscode
als URL-Fragment. Gib deine E-Mail-Adresse ein und bestätige den sechsstelligen
Code aus deinem Postfach. Der Assistent führt anschließend durch Vereinsname,
Anschrift, Impressums-/Datenschutzlinks und einen Test des E-Mail-Versands.
Kommt schon der Anmeldecode nicht an, lässt sich der Versand mit dem
Einrichtungscode direkt im Assistenten prüfen.

Der Link wirkt nur, solange es noch keine Mitgliedschaft gibt. Danach erfolgt die
Anmeldung unter `/app` per E-Mail-Code; weitere Personen werden unter
**Einstellungen › Team** eingeladen. Schlüssel und Datenbankpasswort musst du
nicht von Hand erzeugen oder ins Terminal kopieren.

## 4. Erste Veranstaltung und Betriebsprüfung

1. Richte eine Veranstaltung mit Zeitraum, mindestens einer Klasse, Startgeld und
   Teilnahmebedingungen ein. Speichere sie zunächst als Entwurf.
2. Prüfe Absender, Vereinskontakt und rechtliche Links in den Einstellungen.
3. Öffne die Nennung und durchlaufe mit Testdaten den öffentlichen Link,
   E-Mail-Bestätigung und die Bearbeitung in der Admin-App.
4. Lade ein Testdokument hoch und wieder herunter; sende eine Teameinladung.
   Prüfe Stripe bei Nutzung zuerst im [Testmodus](stripe-payments.md).
5. Erstelle ein [Backup mit Wiederherstellungsprobe](backup-restore.md), bevor
   echte Nennungen angenommen werden.

## Den Server absichern

Der Stack nimmt dir Vieles ab (Geheimnisse, HTTPS, Container ohne
Zusatzrechte), ersetzt aber keine Server-Grundsicherung:

- **Firewall:** Lass von außen nur SSH (22), TCP 80 und TCP/UDP 443 zu.
  Achtung: Docker setzt veröffentlichte Ports an `ufw` und `iptables`-Regeln
  vorbei. Veröffentliche deshalb keine zusätzlichen Ports (etwa für
  PostgreSQL) in `docker-compose.yml`; sie wären trotz `ufw deny` aus dem Internet
  erreichbar. Die mitgelieferte Compose-Datei veröffentlicht nur Caddy.
- **Zugang:** SSH nur mit Schlüssel, kein Passwort-Login, kein Root-Login. Wer
  zur Gruppe `docker` gehört, ist faktisch root und liest alle Geheimnisse und
  Backups; halte diese Gruppe klein.
- **Updates:** Spiele Betriebssystem-Updates regelmäßig ein (z. B.
  `unattended-upgrades`) und aktualisiere NENNBOX nach den
  [Upgrade-Hinweisen](upgrade.md); neue Images enthalten auch Sicherheitskorrekturen.
- **Protokolle:** Caddy schreibt bewusst keine Zugriffsprotokolle. Fehler stehen
  in `docker compose logs`.
- **IPv6:** Ist `AAAA` für die Domain gesetzt und Docker nicht für IPv6
  konfiguriert, sieht die Anwendung IPv6-Besucher möglicherweise mit der
  Gateway-Adresse des Docker-Netzes. Dann teilen sich diese Besucher ein
  gemeinsames Anfragelimit. Auf Servern mit IPv6 prüfe das (`curl -6`,
  Logs) oder setze zunächst nur einen `A`-Eintrag. *(Nicht auf einem
  Dual-Stack-Server verifiziert.)*

## Stoppen, fortsetzen und weiterlesen

```bash
docker compose stop
docker compose up -d
```

Die Container laufen nach dem Start im Hintergrund und mit
`restart: unless-stopped` auch nach einem Serverneustart wieder an, sofern sie
nicht absichtlich gestoppt wurden. Normales `docker compose down` entfernt
Container und Netzwerk, behält aber die benannten Volumes. **Kein
`docker compose down -v`** im laufenden Betrieb: Das löscht die persistenten Daten.

- [Upgrade und Rückkehr zur vorherigen Version](upgrade.md)
- [Backup und Wiederherstellung](backup-restore.md)
- [Fehlerbehebung: DNS, HTTPS, Mail und Dienste](troubleshooting.md)
- [Alle Einstellungen](configuration.md)

Als App auf dem Handy: [NENNBOX als App installieren](app-installation.md).
