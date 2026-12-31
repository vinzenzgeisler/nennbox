---
title: Backup und Restore
description: Die Docker-Installation sichern und wiederherstellen.
sidebar:
  order: 2
---

Die Skripte `deploy/backup.sh` und `deploy/restore.sh` laufen mit Bash auf dem
Docker-Host. Eine Node.js- oder PostgreSQL-Installation ist nicht nötig.

## Was gesichert wird

| Datei | Inhalt |
| --- | --- |
| `database.dump` | PostgreSQL-Dump: Verein, Mitgliedschaften, Veranstaltungen, Nennungen, Postausgang |
| `data.tar.gz` | `/data`: lokale Uploads und `secrets/` (Schlüssel, Datenbankpasswort) |
| `env` | Kopie der `.env` |
| `MANIFEST`, `SHA256SUMS` | Metadaten und Prüfsummen |

Nicht enthalten: die Caddy-Volumes (Zertifikate werden bei Verlust neu angefordert)
und Dateien in S3 oder anderem Speicher außerhalb von `/data` – sichere diese separat.

## Backup erstellen

Stoppe für einen konsistenten Stand die schreibenden Dienste (das Skript tut das nicht):

```bash
docker compose stop caddy api worker
bash deploy/backup.sh "/srv/backups/nennbox-$(date +%Y%m%d-%H%M%S)"
docker compose up -d
```

PostgreSQL muss laufen (`docker compose up -d --wait postgres`). Das Skript
schreibt zuerst in `<Ziel>.partial`, prüft Dump und Archiv und benennt erst dann um;
ein vorhandenes Ziel wird nie überschrieben.

### Verschlüsseln (empfohlen)

Ein Backup enthält Daten **und** Schlüssel. Mit [age](https://age-encryption.org):

```bash
age-keygen -o nennbox-backup.key   # Schlüssel NICHT auf dem Server aufbewahren
export NENNBOX_BACKUP_AGE_RECIPIENT="$(age-keygen -y nennbox-backup.key)"
bash deploy/backup.sh "/srv/backups/nennbox-$(date +%Y%m%d-%H%M%S)"
```

Ergebnis ist `<Ziel>.tar.age`. Backups enthalten personenbezogene Daten:
beachte Löschfristen, kopiere sie auf anderen Speicher und **prüfe regelmäßig die
Wiederherstellung**.

## Wiederherstellen

:::danger
Der Restore **ersetzt** Datenbank, lokale Uploads und Geheimnisse. Er führt Daten
nicht zusammen; Nennungen seit dem Backup fehlen danach.
:::

1. Bereite Installationsverzeichnis, `docker-compose.yml` und `deploy/` aus dem zum
   Backup passenden Quellstand vor und lade die zugehörigen Images. Probe-Restores
   gehören auf einen separaten Host mit Testdomain und Test-SMTP.
2. Lege das Backup außerhalb der Docker-Volumes ab.
3. Starte `bash deploy/restore.sh <Backup-Verzeichnis>`. Das Skript beweist zuerst,
   dass das Backup wiederherstellbar ist, sichert den aktuellen Zustand nach
   `backups/pre-restore-<Zeitstempel>` und stellt bei einem Fehler den alten Stand
   automatisch zurück.

Details, Notfall-Override und Automatisierung mit systemd:
[docs/self-hosting/backup-restore.md](https://github.com/vinzenzgeisler/nennbox/blob/main/docs/self-hosting/backup-restore.md).
