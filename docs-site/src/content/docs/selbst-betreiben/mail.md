---
title: Mail (SMTP)
description: Mailversand einrichten und prüfen.
sidebar:
  order: 5
---

NENNBOX verschickt Mails (Anmeldecodes, Bestätigungen, Status- und Zahlungsmails, Nachrichten) über einen **externen SMTP-Anbieter**, zum Beispiel das Vereinspostfach oder einen Dienst wie Brevo. Ein eigener Mailserver ist nicht vorgesehen. SMTP ist für den Betrieb Pflicht.

## Einrichten

Setze in `.env` (Docker-Stack):

| Variable | Bedeutung |
| --- | --- |
| `MAIL_PROVIDER` | `smtp` (Standard ist `disabled`). |
| `SMTP_HOST`, `SMTP_PORT` | Server des Anbieters, z. B. Port 587 oder 465. |
| `SMTP_SECURE` | `true` für TLS von Verbindungsbeginn an (meist Port 465), sonst `false`. Bei `false` verlangt NENNBOX STARTTLS. |
| `SMTP_USER`, `SMTP_PASSWORD` | Zugangsdaten, nur zusammen. |
| `SMTP_FROM` | Absenderadresse. Bei Brevo und ähnlichen Diensten muss die Domain beim Anbieter verifiziert sein. |
| `CANONICAL_BASE_URL` | Öffentliche Adresse der App (`https://…`). Ohne sie wird keine Mail versendet; der Docker-Stack setzt sie selbst. |

Danach `docker compose up -d` ausführen; ein bloßes `restart` übernimmt geänderte Variablen nicht.

:::caution
**Mailpit** ist nur für Entwicklung und den lokalen Stack. Es fängt Mails ab und stellt nichts zu. Setze `SMTP_HOST` im Betrieb nicht auf `mailpit`.
:::

Antwortadresse und Absender je Verein stellst du in den Organisationseinstellungen ein, nicht über `SMTP_REPLY_TO`.

## Prüfen

Vor dem ersten Administrator hilft auf der Einrichtungsseite **Kommt der Code nicht an? E-Mail-Versand prüfen**: Dort löst du mit dem Einrichtungscode eine Testmail aus und bekommst Hinweise zu typischen Fehlern:

| Fehler | Prüfen |
| --- | --- |
| Host nicht gefunden | Schreibweise von `SMTP_HOST`, DNS auf dem Docker-Host |
| Verbindung abgelehnt / Zeitüberschreitung | Host, Port, ausgehende Firewall |
| TLS-Fehler | Port 465 mit `SMTP_SECURE=true`; 587 mit `false` |
| Anmeldung abgelehnt | `SMTP_USER` und `SMTP_PASSWORD` zusammen; ggf. eigenes SMTP-Passwort des Anbieters |
| Absender abgelehnt | `SMTP_FROM` und Domain beim Anbieter verifizieren |

## Postausgang und fehlende Mails

Reguläre Mails laufen über den Postausgang und den **Worker**. Eine erfolgreiche Testmail beweist daher nicht, dass der Worker läuft. Prüfe bei fehlenden Mails:

1. `docker compose logs --tail=100 worker api`
2. Spam-Ordner und Zustellprotokoll des Anbieters.
3. In der App unter **Nachrichten › Postausgang** den Status; **Erneut versuchen** stößt fehlgeschlagene Mails an.

Zustellung ist „mindestens einmal“: Nach einem Worker-Absturz kann eine Mail doppelt ankommen.

Weitere Hilfe: [GitHub Issues](https://github.com/vinzenzgeisler/nennbox/issues) (kein Support in der Community-Edition).
