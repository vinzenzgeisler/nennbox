# Fehlerbehebung beim Docker-Betrieb

Ausgangspunkt ist der [Docker-Quickstart](quickstart.md). Alle Befehle laufen im
Installationsverzeichnis. Für den Quellcode-/Mailpit-Teststack siehe
[lokaler Leitfaden](../getting-started/community-local.md#fehler-beim-start).

## Zustand und Logs prüfen

```bash
docker compose version
docker info
docker compose ps -a
docker compose logs --tail=100 init postgres migrate api worker caddy
```

`init` und `migrate` sollen mit Exit-Code 0 enden, nicht dauerhaft laufen.
API und Worker brauchen eine erfolgreiche Migration; Caddy wartet auf eine
gesunde API. Ein Fehler weiter vorn kann deshalb mehrere nachgelagerte Dienste
blockieren.

Bevor du Logs weitergibst, entferne personenbezogene Daten, Einrichtungstoken,
Links mit Tokens und Zugangsdaten. `docker compose config` und
Container-Umgebungsvariablen können Geheimnisse enthalten; veröffentliche diese
Ausgaben nicht. Nenne bei einer Fehlermeldung Quellstand, Image-Version,
betroffenen Dienst und die bereinigte Fehlermeldung.

## Image kann nicht geladen werden

- `manifest unknown` / `not found`: Prüfe `NENNBOX_VERSION`. Der Tag muss
  für **beide** Images veröffentlicht sein. Der Beispieltag in `.env.example`
  legt keinen Release an.
- `unauthorized` / `denied`: Prüfe Image-Pfad und die Sichtbarkeit in GHCR.
  Öffentliche Images sollen ohne Registry-Anmeldung ladbar sein.
- Netzwerk-/TLS-Fehler: Prüfe Serverzeit, DNS und ausgehenden HTTPS-Zugriff.
- Verwende `docker compose pull` erneut erst nach Beheben der konkreten Ursache.

## Domain oder HTTPS nicht erreichbar

1. Prüfe mit `nslookup nennbox.verein.example` den A- und gegebenenfalls
   AAAA-Eintrag. Beide müssen diesen Server erreichen; entferne veraltete
   IPv6-Einträge oder korrigiere sie.
2. Prüfe `NENNBOX_DOMAIN`: nur der Hostname, kein Protokoll und kein Pfad.
   `CANONICAL_BASE_URL` wird standardmäßig als `https://<Domain>` abgeleitet;
   eine eigene Überschreibung muss zur Browseradresse passen. Bei einem
   eigenen TLS-Proxy vor der API ist `CANONICAL_BASE_URL` (`https://…`) Pflicht:
   Sonst lehnt die API die https-Herkunft des Browsers bei öffentlichen
   Formularen ab, etwa „Link nicht verfügbar“ beim persönlichen Link.
3. Prüfe beim Hoster und in der Server-Firewall eingehendes TCP 80/443, für
   HTTP/3 zusätzlich UDP 443, und ausgehendes HTTPS. Bei NAT muss die Weiterleitung auf diesen Server zeigen.
4. Bei `address already in use` prüfe `sudo ss -ltnp`: Ein anderer Webserver
   kann 80/443 belegen. Ändere nicht blind die NENNBOX-Ports; öffentliches HTTPS
   braucht weiterhin eine passende Weiterleitung bzw. Proxy-Integration.
5. Lies `docker compose logs --tail=100 caddy`. Zertifikatsausstellung braucht
   erreichbares DNS und die passenden Ports. Bei einer CA-Ratenbegrenzung die
   Ursache korrigieren und die angegebene Wartezeit beachten; wiederholtes
   Löschen von Zertifikatsvolumes hilft nicht.
6. Prüfe im Browser von einem anderen Anschluss
   `https://nennbox.verein.example/health`. Ein grüner interner Caddy-Healthcheck
   bestätigt nur den internen HTTP-Endpunkt, nicht das öffentliche Zertifikat.

Nach Änderungen an `.env` führe `docker compose up -d` aus. Ein bloßes
`docker compose restart` übernimmt geänderte Umgebungsvariablen nicht.

## Kein Anmeldecode oder keine Testmail

Vor dem ersten Administrator öffne den
[Einrichtungslink](quickstart.md#3-ersten-administrator-und-verein-einrichten).
Unter **Kommt der Code nicht an? E-Mail-Versand prüfen** kannst du mit dem
Einrichtungscode eine Testmail auslösen. Der Assistent nennt häufige Ursachen:

| Fehler | Prüfen |
| --- | --- |
| Host nicht gefunden | Schreibweise von `SMTP_HOST`, DNS auf dem Docker-Host |
| Verbindung abgelehnt / Zeitüberschreitung | `SMTP_HOST`, `SMTP_PORT`, ausgehende Firewall, Hoster-Sperren |
| TLS-Fehler | Port 465 mit `SMTP_SECURE=true`; 587 mit `false`. Bei `false` ist STARTTLS Pflicht: Bietet der Server es nicht an, wird bewusst nicht gesendet. Anderen Port oder Anbieter verwenden |
| Anmeldung abgelehnt | `SMTP_USER` und `SMTP_PASSWORD` zusammen; ggf. eigenes SMTP-Passwort des Anbieters |
| Absender abgelehnt | `SMTP_FROM` und Domain beim Anbieter freigeben/verifizieren |
| Empfänger abgelehnt | Zieladresse und Freigaben eines SMTP-Testkontos |

Prüfe auch Spam-Ordner und Zustellprotokoll des SMTP-Anbieters. Nach einer
Korrektur `docker compose up -d` ausführen und einen neuen Code anfordern;
Codes gelten zehn Minuten.

Prüfe `docker compose logs --tail=100 worker api` und den Worker-Zustand:
Die Testmail prüft SMTP direkt, während reguläre Login- und Status-Mails
den Worker/Postausgang benötigen. Eine erfolgreiche Testmail beweist daher
nicht, dass der Worker läuft. Für normale Zustellung muss auch der Worker
erreichbar sein und dieselben Schlüssel verwenden wie die API.

Mailpit gehört nur zum Entwicklungsprofil und stellt **keine** echten Mails zu.
Im Produktivbetrieb `SMTP_HOST` nicht auf `mailpit` setzen. Für Mailpit ist
`SMTP_ALLOW_INSECURE=true` nötig (nur für `mailpit`, `localhost` und Loopback
zulässig), weil Mailpit kein STARTTLS anbietet.

## Einrichtungscode fehlt oder Setup ist geschlossen

```bash
docker compose exec api node deploy/nennbox-cli.mjs setup-link
```

Der Befehl zeigt den vorhandenen Einrichtungslink, erzeugt keinen neuen
Administrator und setzt keine Daten zurück. Teile den Link nicht öffentlich.
Ist bereits eine Mitgliedschaft vorhanden, ist die Ersteinrichtung geschlossen:
Mit der bestehenden Adresse unter `/app` anmelden oder eine Teameinladung nutzen.
Nicht das Datenvolume löschen, um einen neuen Code zu erzwingen.

## Dienste starten nicht oder Migration scheitert

```bash
docker compose logs --tail=100 init postgres migrate
docker compose logs --tail=100 api worker
```

- **Pflichtvariable fehlt:** Ergänze den genannten Namen in `.env`; Domain und
  SMTP aus `.env.example` sind keine funktionierenden Zugangsdaten.
- **PostgreSQL nicht gesund / Passwortfehler:** Prüfe den PostgreSQL-Log und ob
  Datenvolume samt Geheimnissen zur Datenbank gehört. Ein neues Passwort in
  `.env` ändert kein bestehendes Datenbankpasswort. Vorhandene Geheimnisse
  nicht durch Löschen neu erzeugen; gegebenenfalls gemeinsam
  [wiederherstellen](backup-restore.md).
- **Migration fehlgeschlagen:** Notiere die konkrete Fehlermeldung und Version.
  Nicht manuell Migrationstabellen bearbeiten. Dienste im Wartungszustand lassen
  und Ursache beheben oder zum [vorherigen Backup zurückkehren](upgrade.md#bei-einem-fehlgeschlagenen-upgrade).
- **Speicher voll:** Prüfe `df -h` und `docker system df`. Schaffe Platz für
  Daten und Dump, ohne aktive Volumes zu löschen. Kein
  `docker system prune --volumes` als pauschale Reparatur.
- **Netzwerk überlappt (`Pool overlaps`):** Die Standard-Compose-Datei nutzt
  `172.29.88.0/24` und gibt Caddy darin `172.29.88.10`. Bei Konflikt mit VPN,
  LAN oder einem anderen Docker-Netz setze in `.env` einen freien Bereich, z. B.
  `NENNBOX_SUBNET=172.29.99.0/24` und `NENNBOX_CADDY_IP=172.29.99.10`. Die API
  vertraut als Proxy nur dieser Caddy-Adresse; `TRUSTED_PROXIES` selbst nicht
  setzen. Danach `docker compose up -d`.
- **Container startet nicht wegen Berechtigungen:** Die Dienste laufen ohne
  Linux-Capabilities, mit `no-new-privileges` und (API, Worker, Caddy) mit
  schreibgeschütztem Root-Dateisystem; geschrieben wird nur in `/data`, den
  Caddy-Volumes und `/tmp`. Eigene Erweiterungen, die anderswo schreiben, müssen
  ein Volume bekommen. Lockere die Härtung nicht pauschal.

Nach gezielter Korrektur startet `docker compose up -d` die Dienste erneut.
Prüfe danach Status und Logs, nicht nur den Exit-Code des Startbefehls.

## Upload fehlt nach einem Restore

Ein Datenbank-Dump enthält keine Dateien. Prüfe, dass `data.tar.gz` aus demselben
Backup eingespielt wurde und `STORAGE_LOCAL_ROOT` weiterhin auf den gesicherten
Speicher zeigt (Standard `/data/uploads`). S3 oder Speicher außerhalb von
`/data` muss separat wiederhergestellt werden. Danach eine Nennung öffnen und
ein älteres Dokument herunterladen. Vollständiger Ablauf:
[Backup und Wiederherstellung](backup-restore.md).

## Änderung an der Domain oder Konfiguration greift nicht

Bearbeite die `.env` im Installationsverzeichnis und starte mit
`docker compose up -d` neu. Nutze durchgehend dasselbe Compose-Projekt und
denselben Dateisatz. Nach Domainwechsel auch DNS, eine eventuell gesetzte
`CANONICAL_BASE_URL` und den Stripe-Webhook aktualisieren. Bereits versandte
Links enthalten weiterhin die alte Domain; plane gegebenenfalls deren
Weiterleitung separat ein.
