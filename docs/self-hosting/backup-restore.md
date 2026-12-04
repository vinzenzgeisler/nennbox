# Docker-Backup und Wiederherstellung

Diese Anleitung gilt für den [Docker-Stack](quickstart.md). Die Skripte
[`deploy/backup.sh`](../../deploy/backup.sh) und
[`deploy/restore.sh`](../../deploy/restore.sh) laufen mit Bash auf dem Docker-Host;
eine lokale Node.js- oder PostgreSQL-Installation ist nicht nötig. Für
`scripts/community-up.sh` gelten andere Dateien und Skripte:
[lokaler Teststack](local-stack.md#backup-und-vollständige-wiederherstellung).

## Was gesichert wird

| Datei im Backup | Inhalt |
| --- | --- |
| `database.dump` | PostgreSQL-Custom-Dump: Verein, Mitgliedschaften, Veranstaltungen, Nennungen und Postausgang |
| `data.tar.gz` | Inhalt von `/data`: lokale Uploads und `secrets/` (Datenbankpasswort, Einrichtungscode, Schlüssel für Mail-Codes und Einladungen) |
| `env` | Kopie von `.env`: Domain, SMTP-Zugang, Image-Version und eigene Einstellungen |

Der Dump ersetzt kein Dateibackup; Uploads und Schlüssel gehören immer dazu.
Die PostgreSQL-Rohdateien werden nicht kopiert. Die Caddy-Volumes
`caddy-data` (Zertifikate/ACME-Konto) und `caddy-config` sind **nicht** Teil
dieses Backups. Bei Verlust fordert Caddy Zertifikate neu an; DNS, Erreichbarkeit
und Ausstellungslimits können die Wiederinbetriebnahme verzögern.

Bei `STORAGE_PROVIDER=s3` oder einem abweichenden Speicher außerhalb von `/data`
ist der eigentliche Dateibestand ebenfalls **nicht** enthalten: Sichere ihn
separat zum gleichen Datenstand und stelle ihn vor Wiederaufnahme des Betriebs
wieder her.

## Backup erstellen

Führe die Befehle im Installationsverzeichnis aus. Für einen konsistenten Stand
von Datenbank **und** Uploads stoppe alle schreibenden Dienste. Das Skript selbst
stoppt sie nicht; ein Live-Dump allein garantiert keinen gemeinsamen
Datenbank-/Dateistand.

```bash
docker compose stop caddy api worker
bash deploy/backup.sh
docker compose up -d
```

PostgreSQL muss beim Dump laufen. Falls nötig vorher
`docker compose up -d --wait postgres` ausführen. Standardziel ist
`backups/<Zeitstempel>`; ein eigenes Ziel ist möglich:

```bash
bash deploy/backup.sh /srv/backups/nennbox-vor-upgrade
```

Das Skript beschränkt den Zielordner auf Modus 700 und die Dateien auf 600.
Bei einem Fehler die Ursache prüfen; unvollständige Backups nicht als
Wiederherstellungsstand verwenden. Starte die gestoppten Dienste nach der
Fehlerbehebung wieder, sofern keine Wartung mehr ansteht.

Bewahre Backups verschlüsselt, zugriffsbeschränkt und zusätzlich außerhalb dieses
Servers auf. Sie enthalten personenbezogene Daten und Zugangsschlüssel.
Notiere daneben Quellstand, Image-Tag und Digests der passenden Version.
Automatisiere Sicherungen in einem geeigneten Wartungsfenster und prüfe regelmäßig
die Wiederherstellung, nicht nur das Vorhandensein der Dateien.

## Wiederherstellen

**Der Restore ersetzt Datenbank, lokale Uploads und erzeugte Geheimnisse. Er
führt Daten nicht zusammen.** Wähle die Zielinstallation bewusst und sichere
deren aktuellen Zustand zuerst, wenn er noch benötigt wird.

1. Stelle das Installationsverzeichnis mit passender `docker-compose.yml` und
   `deploy/` aus dem zum Backup gehörigen Quellstand bereit. Lade die dazugehörigen
   Images. Verwende für eine Probe einen separaten Docker-Host/VM mit eigener
   Testdomain, Test-SMTP und ohne Zugriff auf produktive Zahlungsdienste.
2. Lege das vollständige Backup außerhalb der Docker-Volumes ab.
3. Prüfe die Ziel-`.env`. Das Restore-Skript kopiert `env` aus dem Backup **nur,
   wenn noch keine `.env` existiert**. Eine vorhandene Datei wird nicht ersetzt.
   Verwende die zum Backup passenden Schlüssel-/Datenbankeinstellungen und
   Image-Versionen; auf einem Ersatzserver Domain und SMTP bewusst anpassen.
4. Nutze durchgehend dasselbe Compose-Projekt (Standard `nennbox`). Bei einem
   abweichenden Projekt setze `COMPOSE_PROJECT_NAME` konsistent in `.env` oder
   exportiere es für alle Befehle in der Shell. Die Skripte reichen eigene
   `-p`-Argumente nicht durch. Der Restore ermittelt das Datenbankvolume aus
   der tatsächlich angelegten PostgreSQL-Containerkonfiguration.
5. Starte den Restore:

```bash
bash deploy/restore.sh /srv/backups/nennbox-vor-upgrade
```

Bestätige die Rückfrage mit `restore`. Das Skript fährt den Stack herunter,
entfernt das PostgreSQL-Volume, ersetzt `/data`, startet PostgreSQL, spielt den
Dump ein und startet den Stack samt Migrationen. Für bewusst unbeaufsichtigte
Wiederherstellungen unterdrückt
`NENNBOX_RESTORE_CONFIRM=yes bash deploy/restore.sh <backup-verzeichnis>` die
Rückfrage; auch das ersetzt die Zieldaten vollständig.

Vorhandene Caddy-Volumes bleiben erhalten. Auf einem neuen Host entstehen sie
neu. Verwende für eine Probewiederherstellung keine produktive DNS-Adresse.

## Wiederherstellung prüfen

```bash
docker compose ps -a
docker compose logs --tail=100 postgres migrate api worker caddy
```

Prüfe HTTPS, `/health`, Anmeldung mit neuem Code, eine gespeicherte Veranstaltung
und Nennung sowie den Download eines **vor dem Backup** gespeicherten Dokuments.
Prüfe anschließend Mailzustellung und gegebenenfalls Zahlungsintegration.
Bestehende Administratoren bleiben erhalten; ein neues Setup ist nicht nötig.
Erst danach den Betrieb freigeben. Bei Fehlern:
[Fehlerbehebung](troubleshooting.md).
