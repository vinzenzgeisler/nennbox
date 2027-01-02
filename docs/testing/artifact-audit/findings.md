# Erste Mängelliste (#509 Schritt A)

Belege: Quelltext (`mail-layout.ts`, `mail.ts`, `packages/artifacts/src/*`), die erzeugten HTML/PDF-Muster und `pdftotext`/`pdffonts`/`pdfinfo`. Die Bildabnahme der Kontaktbögen macht der Lead; Punkte, die nur im Bild prüfbar sind, stehen unter „Im Bild prüfen“.
Abgleich Nennungstool: #146 enthält nur den Funktionsabgleich (Statusmails #255, Nennbestätigung-PDF, Stempelkarten/Haftverzicht #259, Belege → #285). Eine Qualitätsvorlage aus dem Nennungstool liegt nicht vor (offene Owner-Frage im Lead-Kommentar). Startliste und Teilnehmerliste als PDF existieren im Code nicht (`packages/artifacts`), sie konnten nicht gemustert werden.

## Gemeinsam: alle 26 Mails (`mail-layout.ts`)
- Kein Preheader/Vorschautext in keiner Mail; Clients zeigen den Anfang des Kopfs („MSC Bergland e. V.“, Titel) als Vorschau.
- Betreff und `<h1>` sind identisch, oft lang („Nennung eingegangen: Historischer Bergpreis 2027“); Veranstaltung steht dann zusätzlich im Satz und in der Faktentabelle (dreifach).
- Logo: `alt=""` bei 28×28, nur wenn `logoUrl` gesetzt; sonst Textname. Kein Vereinsbild im Muster, Farbe nur als 6-px-Streifen und Button.
- Dark Mode: nur Body, Karte, Footer und `.mail-link` werden überschrieben; Faktentabelle (#f4f5f2) und Hinweisbox (#fbf3e5) bleiben inline hell, Button-Farbe wird nicht angepasst. Nur in Clients mit `prefers-color-scheme` wirksam (Gmail-App/Outlook invertieren selbst).
- Footer 11–12 px in #65736b auf Weiß (ca. 5,0:1, knapp über AA) bzw. #bac5bc auf Dunkel; Rechtslinks nur, wenn konfiguriert; „Gesendet mit NENNBOX“ bei 11 px.
- Nur Arial/Helvetica, kein Textalternativ-/Plaintext-Vergleich im Muster geprüft; Button hat MSO-Fallback (positiv).
- Im Bild prüfen: Abstände, Gewichtung Titel gegen Fakten, Umbruch langer Betreffzeilen bei 600 px.

## Mails je Stück
Alle Mails hängen an dieselbe Faktentabelle Veranstaltung/Klasse/Startnummer (auch Einladung, Rundmail, Code-Mails); das ist der größte gemeinsame Hebel.

**entry-received / accepted / rejected / waitlist-promoted / status-change**
- Zulassung und Ablehnung bestehen aus einem Satz („deine Nennung ist zugelassen/wurde abgelehnt“) plus Tabelle, Button „Zu deiner Nennung“: kein „Wie geht es weiter“, bei Ablehnung keine Begründung.
- Veranstaltung steht im Betreff, Titel, Satz „Veranstaltung: …“ und Tabelle (4-fach in accepted/rejected).
- Tonfall funktional, ohne Anerkennung/Bedauern; Button-Label identisch („Zu deiner Nennung“) für alle Anlässe.
- Nachrücken: verweist für Zahlungsfrist nur auf das Portal, nennt Betrag/Frist nicht.

**payment-received / refund / payment-reminder-1 / payment-reminder-2 / payment-methods-changed**
- Betrag und Verwendungszweck im Fließtext; Betrag erscheint zusätzlich als Zeile der Tabelle, aber nicht hervorgehoben.
- Rückerstattung: ein Satz („wurde erfasst“), Beleg (PDF Erstattungsbeleg) nicht erwähnt/angehängt im Muster; kein Zeitpunkt der Gutschrift.
- Erinnerung 2 unterscheidet sich von 1 nur im Wortlaut; gleiche Aufmachung, kein Fälligkeits-/Betrag-Block.
- Zahlungsdaten der Überweisung stehen im Fließtext („Überweisung an …“), nicht als abgesetzter Block.

**document-rejected**
- Grund steht im Fließtext, „Bitte lade …“ doppelt (Satz und Grund im Muster); keine Angabe, welche Unterlage.

**verification / registration-resume**
- Verification: nach „Hallo Paul Hagedorn,“ kommt kein erklärender Satz, nur Tabelle und Button; Zweck der Mail nicht erklärt.
- Tabelle mit Klasse/Startnummer in einer reinen E-Mail-Bestätigung: mehr als ein Anliegen.

**driver-portal-stepup / driver-portal-challenge-lock / driver-portal-email-change / -changed / driver-portal-link / passenger-link / participant-memory-link / participant-memory-delete**
- Code steht („lautet: 482 913“) im Fließtext ohne typografische Hervorhebung; Gültigkeit 10 Minuten ist belegt, ein „Nicht du?“-Hinweis in stepup nicht.
- challenge-lock: Text beschreibt die Sperre, Handlungsanweisung nur über Button.
- Faktentabelle mit Klasse/Startnummer in Sicherheits- und Gedächtnismails überflüssig.

**team-invitation** (Markenmail NENNBOX)
- Rohwert „als event_admin eingeladen“ (technischer Rollenschlüssel statt Klartext).
- Tabelle zeigt „Klasse M4 bis 250 / Startnummer 169“ in einer Teameinladung (Fahrerdaten, falscher Kontext).
- Absender/Kopf ist der Verein, Marke NENNBOX nur im Fußsatz/Betreff; Frist („bis 20. Mai 2027, Europe/Berlin“) mit Zeitzonenname.

**support-request / ticket-message**
- Im Audit-Muster identischer Text wie message-campaign (Demodaten kollidieren); ohne Button, ohne Ticket-Bezug. Als Mängel-Hinweis: kein Ticket-Kopf sichtbar.

**message-campaign**
- Freitext („Liebe Teilnehmer, …“) in Systemlayout mit Fahrer-Faktentabelle (Klasse/Startnummer), kein Button; Titel = Betreff.

**change-request-decided**
- „genehmigt“ und im Muster zugleich Ablehnungsgrund „Fahrzeugschein nicht lesbar“ (Demotext aus dem Notizfeld, Widerspruch, wird so angezeigt, wenn Notiz gesetzt); Änderung als „Fahrzeug: BMW 2002 → BMW 2002 tii“ lesbar (positiv).

## PDFs
**nennbestaetigung (1 S., `pdf.ts`)**
- Kein Logo, Vereinsname als Textzeile; Datum roh `2027-06-12`, Betrag `95.00 EUR` (Punkt, ISO-Code) statt `12.06.2027` / `95,00 €`; inkonsistent zu den anderen PDFs.
- Schrift DejaVu Sans (Systemschrift-Anmutung), keine Hierarchie zwischen Titel und Daten; GiroCode ohne Erklärtext sichtbar im Text nur als Beschriftung.
- Keine Fußzeile (Erstellt am, Seite, Rechtliches); Klasse/Startnummer fehlen.
- Im Druck: schwarzweiß-tauglich (positiv), Ränder nicht geprüft.

**zahlungsbeleg / rueckzahlungsbeleg (`payment-receipt.ts`)**
- Tabellarisch sauber, aber ohne Logo/Anschrift/Steuerhinweis; Betrag nicht hervorgehoben; Verein nur als Textkopf.
- Fehlt: Vereinsanschrift, Beleg-Aussteller-Angaben, Zahlungsdatum als Uhrzeit nicht nötig; „Keine Rechnung“-Satz nur beim Erstattungsbeleg.
- Zahlungsbeleg ohne ausdrücklichen Hinweis zur Rechtsnatur (Quittung/keine Rechnung).

**kassenabschluss (`cash-report.ts`)**
- Rohwerte: `2027-06-12T06:30:00Z` für Öffnen/Abschluss (UTC-ISO statt lokal), Sitzungs-ID „k1“ statt lesbarem Namen.
- Fließtext-Zeilen statt Tabelle; Differenz/Soll-Ist nicht abgesetzt; keine Unterschriftszeile für Kassenprüfung.
- Eine Schrift, keine Hierarchie.

**haftverzicht (4 S., `print-documents.ts`)**
- 4 Seiten für eine Person: viel Fließtext, Unterschriftsbereich und QR vorhanden (positiv); Logo fehlt.
- Seitenzahl/Fußzeile im Text nicht prüfbar; Hierarchie nur Versalien-Überschriften.

**stempelkarten (1 S., `print-stamp-cards.ts`)**
- 3 Karten je Seite (Muster), ohne Logo; Versalien-Name, Startnummer rechts; Stationsfelder als Text „Papierabnahme / Technische Abnahme / Transponder“.
- „Erstellt 02.01.2027 17:26 MEZ · NENNBOX“ stört als Marken-/Zeitzeile auf der Karte; Schneidehilfe im Bild prüfen.

## Im Bild prüfen (Lead)
Kontrast Footer, Abstände Faktentabelle, Dark-Mode-Brüche bei Tabellen/Hinweisbox, Lesbarkeit langer Betreffzeilen, PDF-Ränder und Schneidelinien.
