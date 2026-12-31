---
title: FAQ
description: Kurze Antworten auf häufige Fragen.
---

## Gibt es Support?

In der Community-Edition **nein**. Hilfe gibt es in dieser Dokumentation und über
[GitHub Issues](https://github.com/vinzenzgeisler/nennbox/issues).

## Was ist der Unterschied zwischen Community und Cloud?

Community wird selbst betrieben und gehört genau einem Verein. Cloud wird von
NENNBOX betrieben. Details: [Community und Cloud](/start/community-und-cloud/).

## Brauche ich einen eigenen Mailserver?

Nein. Du brauchst einen **externen SMTP-Zugang** (z. B. Vereinspostfach oder ein
Mail-Dienst) mit freigegebener Absenderadresse. Ein eigener Mailserver ist nicht vorgesehen.

## Welche Ports muss ich freigeben?

Eingehend TCP 80 und 443, optional UDP 443 (HTTP/3). Andere Ports, etwa für
PostgreSQL, gehören nicht ins Internet.

## Wo ist mein Passwort?

Es gibt keins. Die Anmeldung läuft per **E-Mail-Code**. Ein neuer Code macht den vorherigen ungültig.

## Der Einrichtungslink funktioniert nicht mehr.

Der Link wirkt nur, solange es noch keine Mitgliedschaft gibt. Weitere Personen
lädst du unter **Einstellungen › Team** ein.

## Es kommen keine E-Mails an.

Prüfe `SMTP_*` in der `.env`, ob der Worker läuft (`docker compose ps`) und die
Logs (`docker compose logs worker`). Absender-Domain beim Anbieter verifizieren.

## Welche Version soll ich einsetzen?

`NENNBOX_VERSION` ist Pflicht und muss ein veröffentlichter Release-Tag sein.
Es gibt keinen `latest`-Fallback. Stand: Es ist noch kein Release veröffentlicht
(siehe [Release Notes](/release-notes/)).

## Wie sichere ich meine Daten?

Mit `deploy/backup.sh`, am besten verschlüsselt, und mit regelmäßiger Restore-Probe.
Siehe [Backup und Restore](/selbst-betreiben/backup-und-restore/).

## Kann ich ohne Stripe Geld einnehmen?

Ja. Ohne Stripe zahlen Teilnehmende per Überweisung; Zahlungen lassen sich auch
manuell erfassen (Kasse). Online-Zahlung braucht die Stripe-Einrichtung.

## Darf ich `docker compose down -v` ausführen?

Nicht im laufenden Betrieb: Es löscht die persistenten Daten. `docker compose down`
ohne `-v` behält die Volumes.

## Kann ich auf eine ältere Version zurück?

Nicht durch bloßes Ändern des Tags. Rückwärtsmigrationen sind nicht vorgesehen;
stelle Quellstand, Images, Konfiguration und Backup gemeinsam wieder her.
Siehe [Updates](/selbst-betreiben/updates/).

## Ist NENNBOX datenschutzkonform?

Das hängt vom Betrieb ab und lässt sich hier nicht zusichern. Diese Dokumentation
gibt technische Hinweise, aber keine Rechtsberatung. Siehe
[Sicherheit und Datenschutz](/selbst-betreiben/sicherheit-und-datenschutz/).

## Wo melde ich Fehler oder Wünsche?

In den [GitHub Issues](https://github.com/vinzenzgeisler/nennbox/issues).
