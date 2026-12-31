---
title: Sicherheit und Datenschutz-Hinweise
description: Betriebshinweise – keine Rechtsberatung.
sidebar:
  order: 6
---

:::caution[Keine Rechtsberatung]
Diese Seite enthält technische Hinweise. Sie ersetzt weder eine rechtliche Prüfung
noch eine Datenschutzerklärung. Als Betreiber bist du für Datenschutz und
Aufbewahrung selbst verantwortlich.
:::

## Server

- Nur SSH, TCP 80 und TCP/UDP 443 von außen zulassen; keine zusätzlichen Docker-Ports veröffentlichen.
- SSH nur mit Schlüssel; die Gruppe `docker` klein halten.
- Betriebssystem und NENNBOX regelmäßig aktualisieren.
- Caddy schreibt bewusst keine Zugriffsprotokolle.

## Geheimnisse und Backups

- `.env` mit `chmod 600`; Geheimnisse nie ins Repository.
- Backups enthalten personenbezogene Daten und Schlüssel: verschlüsseln, getrennt aufbewahren, Löschfristen beachten.

## Daten in NENNBOX

- **Teilnehmer-Gedächtnis:** freiwillig, Standard **Aus**; Frist 12–36 Monate (Standard 24).
- **Uploads unbestätigter Nennungen:** werden nach Ablauf der Frist entfernt (Standard 7 Tage).
- **Eingehende Ticket-Mails:** Eingangsdatensätze werden nach 30 Tagen gelöscht.

Vollständige Beschreibung der Fristen und des Löschbetriebs:
[docs/self-hosting/privacy.md](https://github.com/vinzenzgeisler/nennbox/blob/main/docs/self-hosting/privacy.md).
