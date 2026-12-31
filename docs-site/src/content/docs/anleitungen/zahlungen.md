---
title: Zahlungen
description: Zahlungsarten einstellen, Zahlungen verbuchen und Erinnerungen senden.
sidebar:
  order: 4
---

## Zahlungsarten einstellen

**Menüpfad:** Einstellungen › Zahlungsarten („Überweisung, Onlinezahlung und Kasse vor Ort“)

Unter **Zahlungsarten für diese Veranstaltung** schaltest du an, wie Teilnehmende ihr Startgeld bezahlen können:

- **Überweisung anbieten**: Die Bankdaten stehen auf der Zahlungsaufforderung. Die Bankverbindung gilt für die Organisation; ohne hinterlegte Bankverbindung ist die Überweisung für Teilnehmende nicht verfügbar.
- **Online bezahlen anbieten (Stripe)**: Karte und weitere Zahlungsarten über Stripe. Das ist eine Möglichkeit, kein Muss. Es funktioniert nur, wenn du Stripe auf deinem Server eingerichtet hast (siehe [Konfiguration](/selbst-betreiben/konfiguration/)). Ist Stripe nicht eingerichtet, zeigt NENNBOX an dieser Stelle einen Hinweis.
- **Kasse vor Ort anbieten**: Zahlung im Nennbüro am Veranstaltungstag.

Ändern sich die Zahlungsarten, während schon Rechnungen oder Zahlungen laufen, fragt NENNBOX mit „Zahlungsart wirklich ändern?“ nach und nennt, was betroffen ist. Begonnene Zahlungen bleiben buchbar.

Bei **Erstattung** stellst du die Regeln für Absagen und abgelehnte Nennungen ein, zum Beispiel ob Online-Zahlungen bei Absage automatisch erstattet werden.

## Zahlungen im Blick

**Menüpfad:** Zahlungen

Die Bereiche: **Überblick**, **Offene Posten**, **Buchungen**, **Erstattungen**, **Kontoauszug**, **Fristen und Erinnerungen** und die Kassenabschlüsse.

### Überweisung verbuchen

1. **Zahlungen › Kontoauszug**: Kontoauszug als CAMT.053-XML oder CSV auswählen.
2. Prüfe die Posten. **Importieren bucht nichts.** Gebucht wird erst, wenn du einen Eingang einer Nennung zuordnest.
3. Nicht passende Posten lassen sich zuordnen oder ignorieren.

### Kasse vor Ort

Öffne **Zahlungen › Veranstaltungsmodus: Kasse**, dort buchst du und schließt die Kasse ab. Die Rolle **Kasse** darf buchen und erstatten (siehe [Team & Rollen](/anleitungen/team-und-rollen/)). Mehr dazu auf [Veranstaltungstag](/anleitungen/veranstaltungstag/).

### Fristen und Erinnerungen

Unter **Zahlungen › Fristen und Erinnerungen** legst du fest, wann eine Forderung entsteht (**Forderung ab**), die **Frist in Tagen** und ob **Erinnerungen automatisch senden** (mit Stufen). Dafür muss der [Mailversand](/selbst-betreiben/mail/) laufen.

### Erstattungen

Wird eine Nennung zurückgezogen, abgelehnt oder abgesagt, entstehen Erstattungsaufträge. Sie erscheinen unter **Zahlungen › Erstattungen**.

:::note
Ändert sich das Startgeld einer bezahlten Nennung, bucht NENNBOX nichts automatisch nach oder zurück. Die Differenz klärst du hier.
:::

:::caution[Stand]
Der Ablauf der Stripe-Einrichtung (Schlüssel, Webhook) steht im Repository unter `docs/self-hosting/stripe-payments.md`. Diese Seite sagt nichts über Gebühren oder Verfügbarkeit von Zahlungsarten zu.
:::
