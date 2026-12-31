---
title: Docker-Installation
description: NENNBOX Community auf einem Linux-Server mit Docker Compose einrichten.
sidebar:
  order: 1
---

Diese Anleitung richtet eine Community-Installation für **einen Verein** ein:
fertige Images, PostgreSQL, API, Worker und Caddy mit automatischem HTTPS.
Node.js, npm, ein eigener Mailserver und ein Cloud-Konto sind nicht nötig.

:::note
Kein Support in der Community-Edition – bei Problemen helfen
[Fehlerbehebung](https://github.com/vinzenzgeisler/nennbox/blob/main/docs/self-hosting/troubleshooting.md)
und [GitHub Issues](https://github.com/vinzenzgeisler/nennbox/issues).
:::

## Voraussetzungen

- Linux-Server mit Docker Engine und **Compose v2**, Bash und Git. Als
  Planungsstart für einen kleinen Verein: 2 CPU-Kerne, 2 GB RAM, 20 GB Speicher
  (der Bedarf hängt vor allem von Uploads ab).
- Eine Domain (z. B. `nennbox.verein.example`), deren DNS-A-Eintrag auf den Server zeigt.
- Eingehend TCP **80 und 443** (optional UDP 443), frei von anderen Diensten.
- Ein externer **SMTP-Zugang** mit freigegebener Absenderadresse. Login-Codes,
  Einladungen und Bestätigungen brauchen echte Mailzustellung.

Prüfe `docker compose version` und `docker info`.

## 1. Dateien und Konfiguration

```bash
git clone https://github.com/vinzenzgeisler/nennbox.git
cd nennbox
cp .env.example .env
chmod 600 .env
```

Trage in `.env` mindestens ein:

```dotenv
NENNBOX_VERSION=<veröffentlichter Release-Tag>
NENNBOX_DOMAIN=nennbox.verein.example
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=dein-smtp-benutzer
SMTP_PASSWORD='dein-smtp-passwort'
SMTP_FROM=anmeldung@verein.example
```

- Die Domain steht **ohne** `https://` und ohne Pfad.
- Für SMTP-Port 465 gilt `SMTP_SECURE=true`.
- `NENNBOX_VERSION` ist Pflicht; es gibt keinen `latest`-Fallback. Verwende einen
  tatsächlich veröffentlichten Tag, der in beiden Images (`nennbox`, `nennbox-web`) existiert.

Alle Variablen: [Konfiguration und ENV-Referenz](/selbst-betreiben/konfiguration/).

## 2. Starten

```bash
docker compose pull
docker compose up -d
docker compose ps -a
```

Beim ersten Start erzeugt `init` die Geheimnisse, PostgreSQL startet, `migrate`
führt die Datenbankmigrationen aus, dann laufen API, Worker und Caddy. Das
Zertifikat kann beim ersten Mal einige Minuten brauchen. `init` und `migrate`
enden mit Code 0 – das ist normal.

Prüfe `https://<deine-domain>/health` und danach `https://<deine-domain>/app`.

## 3. Server absichern

Der Stack ersetzt keine Server-Grundsicherung:

- Lass von außen nur SSH, TCP 80 und TCP/UDP 443 zu. Docker umgeht `ufw`-Regeln
  für veröffentlichte Ports – veröffentliche keine zusätzlichen Ports
  (z. B. für PostgreSQL).
- SSH nur mit Schlüssel. Wer in der Gruppe `docker` ist, hat faktisch Root-Rechte.
- Spiele Betriebssystem- und [NENNBOX-Updates](/selbst-betreiben/updates/) regelmäßig ein.

## Stoppen und fortsetzen

```bash
docker compose stop
docker compose up -d
```

:::danger
Nie `docker compose down -v` im laufenden Betrieb: Das löscht die Daten.
:::

Weiter: [Erstanmeldung und erster Admin](/get-started/erstanmeldung/).
