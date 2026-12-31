---
title: Erstanmeldung und erster Admin
description: Den ersten Administrator und den Verein einrichten.
sidebar:
  order: 2
---

## Einrichtungslink erzeugen

```bash
docker compose exec api node deploy/nennbox-cli.mjs setup-link
```

Öffne den ausgegebenen Link **privat** im Browser. Er enthält den
Einrichtungscode als URL-Fragment.

## Einrichten

1. Gib deine E-Mail-Adresse ein und bestätige den sechsstelligen Code aus deinem Postfach.
2. Der Assistent führt durch Vereinsname, Anschrift, Impressums- und
   Datenschutzlinks und einen Test des E-Mail-Versands.

Kommt schon der Anmeldecode nicht an, lässt sich der Versand mit dem
Einrichtungscode direkt im Assistenten prüfen.

## Danach

- Der Link wirkt nur, **solange es noch keine Mitgliedschaft gibt**. Sobald der
  erste Administrator existiert, lehnt `/setup` jede Anfrage ab.
- Die Anmeldung läuft unter `/app` per **E-Mail-Code**. Es gibt kein Passwort.
- Weitere Personen lädst du unter **Einstellungen › Team** ein.
- Schlüssel und Datenbankpasswort musst du nicht von Hand erzeugen.

## Probleme

- **Code kommt nicht an:** SMTP-Einstellungen prüfen, `docker compose logs worker`
  ansehen. Der Worker muss laufen; ein neuer Code macht den vorherigen ungültig.
- Weitere Hinweise: [Fehlerbehebung im Repository](https://github.com/vinzenzgeisler/nennbox/blob/main/docs/self-hosting/troubleshooting.md).

Weiter: [Erste Veranstaltung](/get-started/erste-veranstaltung/).
