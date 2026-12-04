# Docker-Installation aktualisieren

Diese Anleitung gilt für den [Docker-Quickstart](quickstart.md), nicht für den
[Quellcode-Teststack](local-stack.md). Plane ein Wartungsfenster; es gibt keine
Zusage eines unterbrechungsfreien Upgrades oder eines Schema-Downgrades.

## Vorbereiten

1. Lies die Release-Hinweise und den [Changelog](../../CHANGELOG.md). Prüfe auf
   neue Pflichtvariablen und Hinweise zu Migrationen.
2. Notiere den bisherigen Quellstand (`git rev-parse HEAD`), den gesetzten
   `NENNBOX_VERSION`-Tag und die verwendeten Images (`docker compose images`).
   Bei `latest` notiere auch die Image-IDs/Digests und sichere die bisherigen
   Images für eine mögliche Rückkehr: Der Tag allein ist nicht reproduzierbar.
3. Erstelle ein [konsistentes, verifiziertes Backup](backup-restore.md#backup-erstellen).
   Bewahre es samt bisherigem Quellstand und Images bis nach der Abnahme auf.

## Aktualisieren

Alle Befehle laufen im Installationsverzeichnis. API, Worker und Caddy sollen
während des Updates gestoppt bleiben; PostgreSQL darf laufen.

```bash
docker compose stop caddy api worker
```

Wechsle die Betriebsdateien auf den gewünschten veröffentlichten Release-
Quellstand, z. B. mit `git fetch --tags` und `git switch --detach <release-tag>`
(Platzhalter ersetzen). Bewahre lokale Anpassungen; überschreibe sie nicht.
Setze `NENNBOX_VERSION` in `.env` auf den entsprechenden veröffentlichten
Image-Tag. Prüfe neue Optionen anhand von `.env.example`, ohne deine `.env`
durch die Beispieldatei zu ersetzen.

```bash
docker compose pull
docker compose up -d
docker compose ps -a
docker compose logs --tail=100 migrate api worker caddy
```

`init` behält vorhandene Geheimnisse. `migrate` wendet ausstehende Migrationen
vor dem Start der neuen API und des Workers an; bei einem Fehler starten die
abhängigen Dienste nicht erfolgreich. Migrationen sind kein automatischer
Rollback des gesamten Updates. Zur Diagnose siehe
[Fehlerbehebung](troubleshooting.md#dienste-starten-nicht-oder-migration-scheitert).

## Abnehmen

- HTTPS und `/health` erreichen, unter `/app` mit einem frischen E-Mail-Code
  anmelden.
- Vorhandene Veranstaltung und Nennung öffnen; ein vorhandenes Dokument
  herunterladen.
- Testmail versenden und prüfen, dass Worker und Mailzustellung funktionieren.
- Bei Stripe-Nutzung Webhook-Zustellung und Zahlungsansicht prüfen.
- Erst nach erfolgreicher Prüfung das Wartungsfenster beenden und neue Backups
  als Wiederherstellungsstand verwenden.

## Bei einem fehlgeschlagenen Upgrade

Stoppe Caddy, API und Worker. Sichere bei Bedarf Diagnoseinformationen und
zwischenzeitlich hinzugekommene Daten separat. Neue Nennungen seit dem Backup
sind bei einem vollständigen Restore nicht enthalten.

Ein bloßes Zurücksetzen des Image-Tags ist nach Schemaänderungen nicht sicher.
Stelle stattdessen den **vorherigen Quellstand, die vorherigen Images, die damalige
Konfiguration und das zugehörige Backup** gemeinsam wieder her, wie unter
[Wiederherstellung](backup-restore.md#wiederherstellen) beschrieben. Automatische
Rückwärtsmigrationen sind nicht vorgesehen.
