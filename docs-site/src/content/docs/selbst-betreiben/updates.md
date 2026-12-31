---
title: Updates und Migration
description: Die Docker-Installation auf eine neue Version aktualisieren.
sidebar:
  order: 3
---

Plane ein Wartungsfenster. Es gibt keine Zusage eines unterbrechungsfreien Updates
und keinen automatischen Schema-Downgrade.

## Vorbereiten

1. Lies [Release Notes](/release-notes/) und Changelog; achte auf neue Pflichtvariablen.
2. Notiere Quellstand (`git rev-parse HEAD`), `NENNBOX_VERSION` und Images (`docker compose images`).
3. Erstelle ein [verifiziertes Backup](/selbst-betreiben/backup-und-restore/) und bewahre
   es bis nach der Abnahme auf.

## Aktualisieren

```bash
docker compose stop caddy api worker
git fetch --tags
git switch --detach <release-tag>
# NENNBOX_VERSION in .env auf den passenden Tag setzen;
# neue Optionen aus .env.example übernehmen, ohne .env zu ersetzen
docker compose pull
docker compose up -d
docker compose ps -a
docker compose logs --tail=100 migrate api worker caddy
```

`init` behält vorhandene Geheimnisse; `migrate` wendet Migrationen vor dem Start
der neuen API an.

## Abnehmen

- HTTPS und `/health` erreichbar; Anmeldung unter `/app` mit frischem E-Mail-Code.
- Veranstaltung und Nennung öffnen; ein Dokument herunterladen.
- Testmail versenden; bei Stripe Webhook-Zustellung prüfen.

## Bei einem Fehlschlag

Ein bloßes Zurücksetzen des Image-Tags ist nach Schemaänderungen nicht sicher.
Stelle **Quellstand, Images, Konfiguration und das zugehörige Backup gemeinsam**
wieder her (siehe [Restore](/selbst-betreiben/backup-und-restore/)).
