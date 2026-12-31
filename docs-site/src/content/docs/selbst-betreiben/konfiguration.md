---
title: Konfiguration und ENV-Referenz
description: Die wichtigsten Umgebungsvariablen der Community-Installation.
sidebar:
  order: 1
---

Alle Einstellungen kommen aus Umgebungsvariablen von **API** und **Worker**. Im
[Docker-Stack](/get-started/docker-installation/) ist `.env` die Konfigurationsdatei.
Nach Änderungen: `docker compose up -d`. Ungültige Konfiguration bricht den Start mit
den Namen der betroffenen Variablen ab; Werte erscheinen nie in der Fehlermeldung.

Der Docker-Stack erzeugt Schlüssel, Datenbankpasswort und Einrichtungscode selbst
(unter `/data/secrets`) und setzt `DATABASE_URL` und `CANONICAL_BASE_URL`, wenn du
sie nicht angibst. **Geheimnisse gehören nie ins Repository.**

:::note
Dies ist eine Auswahl. Die vollständige, maßgebliche Referenz steht in
[docs/self-hosting/configuration.md](https://github.com/vinzenzgeisler/nennbox/blob/main/docs/self-hosting/configuration.md).
:::

## Docker-Betrieb

| Variable | Bedeutung |
| --- | --- |
| `NENNBOX_DOMAIN` | **Pflicht.** Öffentlicher Hostname ohne Protokoll und Pfad. |
| `NENNBOX_VERSION` | **Pflicht.** Veröffentlichter Release-Tag für App und Web. Kein `latest`-Fallback. |
| `NENNBOX_IMAGE`, `NENNBOX_WEB_IMAGE` | Alternative Image-Repositories (ohne Tag). |
| `NENNBOX_HTTP_PORT`, `NENNBOX_HTTPS_PORT` | Veröffentlichte Host-Ports, Standard 80/443. |
| `NENNBOX_SUBNET`, `NENNBOX_CADDY_IP` | Docker-Netz, nur bei Kollisionen ändern. |
| `NENNBOX_SERVER_IP` | Optional: erwartete Server-IPs für den DNS-Vergleich in den Einstellungen. |
| `COMPOSE_PROJECT_NAME` | Standard `nennbox`. |

## Anmeldung

| Variable | Bedeutung |
| --- | --- |
| `STAFF_EMAIL_CODE_ENABLED` | `true` schaltet die Anmeldung per Mail-Code ein (Standard `false`). |
| `STAFF_EMAIL_CODE_KEY` | 64 Hex-Zeichen, geheim; gleicher Wert für API und Worker. |
| `SETUP_TOKEN` | Einmaliger Nachweis für den ersten Administrator unter `/setup`. |
| `TEAM_INVITATION_TOKEN_KEY` | 64 Hex-Zeichen, geheim; schützt Einladungs- und persönliche Links. |
| `CANONICAL_BASE_URL` | Öffentliche Adresse der App; muss HTTPS sein (HTTP nur für `localhost`/`127.0.0.1`). |

## Mail

| Variable | Bedeutung |
| --- | --- |
| `MAIL_PROVIDER` | `disabled` (Standard) oder `smtp`. |
| `SMTP_HOST`, `SMTP_PORT` | Server des Anbieters (z. B. 587 oder 465). |
| `SMTP_SECURE` | `true` für TLS ab Verbindungsbeginn (meist 465), sonst `false` – dann wird STARTTLS verlangt. |
| `SMTP_USER`, `SMTP_PASSWORD` | Zugangsdaten, nur zusammen. |
| `SMTP_FROM` | Absenderadresse; die Domain muss beim Anbieter verifiziert sein. |
| `SMTP_ALLOW_INSECURE` | Nur Entwicklung (Mailpit/localhost). |

## Online-Zahlung (Stripe)

Alle drei Schlüssel zusammen oder keiner.

| Variable | Bedeutung |
| --- | --- |
| `STRIPE_SECRET_KEY` | Geheimer API-Schlüssel (`sk_…`). |
| `STRIPE_PUBLISHABLE_KEY` | Öffentlicher Schlüssel (`pk_test_…` oder `pk_live_…`). |
| `STRIPE_WEBHOOK_SECRET` | Signaturgeheimnis des Endpunkts `/webhooks/stripe`. |

## Dateispeicher

| Variable | Bedeutung |
| --- | --- |
| `STORAGE_PROVIDER` | `disabled` (Standard), `local` oder `s3`; in API und Worker gleich. |
| `STORAGE_LOCAL_ROOT` | Pflicht bei `local`; ins Backup aufnehmen. |
| `STORAGE_S3_BUCKET` | Pflicht bei `s3`. |
| `REGISTRATION_UPLOAD_RETENTION_DAYS` | Wie lange Uploads unbestätigter Nennungen bleiben (1–365, Standard 7). |

## Öffentliche Nennung und Proxy

| Variable | Bedeutung |
| --- | --- |
| `PUBLIC_REGISTRATION_ORG_LIMIT` | Anfragen pro Fenster und Client (Standard 60). |
| `PUBLIC_REGISTRATION_EVENT_LIMIT` | Anfragen pro Fenster, Client und Veranstaltung (Standard 8). |
| `PUBLIC_REGISTRATION_WINDOW_SECONDS` | Länge des Fensters (Standard 60). |
| `TRUSTED_PROXIES` | IPs/CIDRs von Reverse-Proxys, deren `X-Forwarded-For` vertraut wird. |

## Datenschutz

| Variable | Bedeutung |
| --- | --- |
| `PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS` | Standard-Inaktivitätsfrist des Teilnehmer-Gedächtnisses: 730 Tage, erlaubt 365–1095. |

## Hilfe-Links in der App

`NENNBOX_HELP_DOCUMENTATION_URL`, `NENNBOX_HELP_ISSUES_URL`,
`NENNBOX_HELP_REPOSITORY_URL` und `NENNBOX_HELP_RELEASES_URL` ersetzen die Links
im Profilmenü (nur absolute HTTP(S)-URLs).
