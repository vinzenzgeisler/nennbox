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
| `MANIFEST` | Zeitpunkt, Compose-Projekt, Domain, Image und Schema-Stand (Anzahl der Migrationen) |
| `SHA256SUMS` | Prüfsummen aller übrigen Dateien |

Der Dump ersetzt kein Dateibackup; Uploads und Schlüssel gehören immer dazu.
Die PostgreSQL-Rohdateien werden nicht kopiert. Die Caddy-Volumes
`caddy-data` (Zertifikate/ACME-Konto) und `caddy-config` sind **nicht** Teil
dieses Backups. Bei Verlust fordert Caddy Zertifikate neu an; DNS, Erreichbarkeit
und Ausstellungslimits können die Wiederinbetriebnahme verzögern. Wiederholte
Wiederherstellungen auf einem neuen Host können die Ausstellungslimits von
Let's Encrypt erreichen; für Proben deshalb eine Testdomain oder `tls internal`
verwenden.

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
`backups/<Zeitstempel>`; ein eigenes Ziel ist möglich. Nimm dann einen
Zeitstempel in den Namen auf:

```bash
bash deploy/backup.sh "/srv/backups/nennbox-$(date +%Y%m%d-%H%M%S)"
```

Das Skript arbeitet so, dass ein Fehler nie ein bestehendes Backup beschädigt:

- Es schreibt zuerst in `<Ziel>.partial` und prüft dort alles: Der Dump muss von
  `pg_restore --list` gelesen werden können, das Datenarchiv wird aufgelistet,
  `SHA256SUMS` und `MANIFEST` werden geschrieben und geprüft.
- Erst danach wird das Verzeichnis in einem Schritt in `<Ziel>` umbenannt. Ein
  Backup ist also entweder vollständig vorhanden oder gar nicht.
- Ein bereits vorhandenes Ziel wird **nie** überschrieben oder ergänzt; das
  Skript bricht ab. Bei einem Fehler verschwindet das `.partial`-Verzeichnis,
  frühere Backups bleiben unberührt. Bleibt eines nach einem Absturz liegen,
  entferne es von Hand, wenn kein anderes Backup läuft.
- Das Zielverzeichnis hat Modus 700, die Dateien 600.

### Verschlüsseln (empfohlen)

Ein Backup enthält Daten **und** Schlüssel. Mit [age](https://age-encryption.org)
wird nur Chiffretext abgelegt:

```bash
age-keygen -o nennbox-backup.key      # einmalig, Schlüssel NICHT auf diesem Server aufbewahren
export NENNBOX_BACKUP_AGE_RECIPIENT="$(age-keygen -y nennbox-backup.key)"
bash deploy/backup.sh "/srv/backups/nennbox-$(date +%Y%m%d-%H%M%S)"
```

Das Ergebnis ist `<Ziel>.tar.age`. Der öffentliche Schlüssel genügt zum
Verschlüsseln; den privaten Schlüssel (`nennbox-backup.key`) brauchst du nur zur
Wiederherstellung. Bewahre ihn getrennt vom Server und getrennt von den Backups
auf, sonst schützt die Verschlüsselung nichts. Während des Laufs liegt kurz ein
unverschlüsseltes `.partial`-Verzeichnis (Modus 700) neben dem Ziel; es wird
anschließend entfernt.

### Automatisieren und aufbewahren

Beispiel für einen täglichen Lauf mit systemd (Pfade anpassen). Das Skript
verlangt ein neues Ziel; der Zeitstempel sorgt dafür, dass jeder Lauf ein neues
Backup anlegt. Für ein konsistentes Backup werden die schreibenden Dienste kurz
gestoppt.

```ini
# /etc/systemd/system/nennbox-backup.service
[Service]
Type=oneshot
WorkingDirectory=/opt/nennbox
Environment=NENNBOX_BACKUP_AGE_RECIPIENT=age1…
ExecStart=/bin/sh -c 'docker compose stop caddy api worker && bash deploy/backup.sh /srv/backups/nennbox-$(date +%%Y%%m%%d-%%H%%M%%S); status=$?; docker compose up -d; exit $status'
ExecStartPost=/usr/bin/find /srv/backups -maxdepth 1 -name 'nennbox-*' -mtime +30 -exec rm -rf {} +
```

```ini
# /etc/systemd/system/nennbox-backup.timer
[Timer]
OnCalendar=*-*-* 03:30
Persistent=true
[Install]
WantedBy=timers.target
```

`systemctl enable --now nennbox-backup.timer` aktiviert den Zeitplan. Die
Aufbewahrungsfrist (hier 30 Tage) ist eine Beispielvorgabe; kopiere die Backups
zusätzlich auf einen anderen Server oder Speicher und prüfe regelmäßig die
Wiederherstellung, nicht nur das Vorhandensein der Dateien. Notiere daneben
Quellstand, Image-Tag und Digests der passenden Version. Backups enthalten
personenbezogene Daten: Beachte Löschfristen.

Datenschutzfristen, Backup-Ablauf und S3-Versionen: siehe
[Datenschutz und Löschbetrieb](privacy.md).

## Wiederherstellen

**Der Restore ersetzt Datenbank, lokale Uploads und erzeugte Geheimnisse. Er
führt Daten nicht zusammen.** Das Skript ändert aber erst dann etwas, wenn das
Backup als wiederherstellbar bewiesen ist, und sichert zuvor den aktuellen
Zustand.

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
   `-p`-Argumente nicht durch.
5. Starte den Restore:

```bash
bash deploy/restore.sh /srv/backups/nennbox-20261204-033000
# verschlüsselt:
NENNBOX_RESTORE_AGE_IDENTITY=/pfad/zu/nennbox-backup.key \
  bash deploy/restore.sh /srv/backups/nennbox-20261204-033000.tar.age
```

Das Skript arbeitet in dieser Reihenfolge und bricht bei jedem Fehler ab:

1. **Backup prüfen:** Dateien vorhanden, `SHA256SUMS` stimmen, Datenarchiv ist
   lesbar, `MANIFEST` gültig. Ein abgeschnittenes oder verändertes Backup wird
   hier abgelehnt.
2. **Zielinstallation nennen und bestätigen:** Das Skript zeigt Compose-Projekt,
   Domain und Volume-Namen. Du musst den **Projektnamen** eintippen (nicht
   „restore“). Für unbeaufsichtigte Läufe setze
   `NENNBOX_RESTORE_CONFIRM=<Projektname>`; `yes` genügt nicht mehr. So trifft ein
   Tippfehler im falschen Verzeichnis nicht die falsche Installation.
3. **Probe in Wegwerf-Containern:** Der Dump wird in eine temporäre
   PostgreSQL-Instanz geladen, das Datenarchiv in ein temporäres Volume entpackt
   und der Schema-Stand mit dem installierten Image verglichen. Ein Backup mit
   neuerem Schema als das Image wird abgelehnt (`NENNBOX_VERSION` anpassen).
   Bis hierher ist die Installation unverändert.
4. **Aktuellen Zustand sichern:** nach `backups/pre-restore-<Zeitstempel>`
   (unverschlüsselt, Modus 700). Schlägt das fehl, ändert das Skript nichts.
   Auf einem neuen Server ohne Daten entfällt dieser Schritt.
5. **Ersetzen:** Stack herunterfahren, PostgreSQL-Volume leeren, `/data` mit dem
   geprüften Stand füllen, Dump einspielen, Stack samt Migrationen starten.
   Scheitert dieser Schritt, stellt das Skript den gesicherten Zustand
   automatisch wieder her. Gelingt auch das nicht, liegt der alte Stand
   unversehrt in `backups/pre-restore-<Zeitstempel>` und lässt sich mit
   `bash deploy/restore.sh backups/pre-restore-<Zeitstempel>` zurückholen.

Nach erfolgreicher Abnahme kannst du `backups/pre-restore-<Zeitstempel>`
löschen; es enthält personenbezogene Daten und Schlüssel des alten Stands.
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

## Update mit Migration 0072/0073

Vor dem Update ein Backup anlegen: Migration 0072 löscht unwiderruflich
Gesundheitsdaten und Beifahrer aus den Teilnehmer-Memory-Kopien sowie die
Memory-Daten von Einwilligungen, die keiner eindeutigen Person zugeordnet werden
können (diese müssen neu einwilligen). Es gibt keine Down-Migration; die
Wiederherstellung erfolgt aus dem Backup.
