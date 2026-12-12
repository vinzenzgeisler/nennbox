# Verwaltung auf dem Handy

Teil 1 und 2 von [#292](https://github.com/vinzenzgeisler/nennbox/issues/292): Nennungsliste
und Detailansicht (Teil 1), Zahlungen, Übersicht, Tickets und Nachrichten (Teil 2). Ziel ist „schnell nachschauen und handeln“; die Desktop-Ansichten
(1440/1024 px) bleiben unverändert.

## Wann gilt das Handy-Layout?

`useCompactTouch()` (`packages/ui/src/compact-touch`) ist wahr bei höchstens 600 px
Breite **oder** bei einem Touch-Gerät (`pointer: coarse`) bis 860 px, der Grenze der
unteren Navigationsleiste. Breiter oder mit Maus gilt das bestehende Layout. Die
Entscheidung fällt in `AdminEntryList` (Liste) und `AdminEntryDetail` (Detail); beide
Layouts teilen Daten, Filter, Auswahl und Statusänderungen.

## Bausteine (`packages/ui`)

| Baustein | Aufgabe |
| --- | --- |
| `BottomSheet`, `SheetOptions` | Modales Sheet (natives `<dialog>`): Fokusfalle (Tab bleibt im Sheet), Escape und Zurück-Geste (`cancel`-Ereignis) schließen, Tipp auf den Hintergrund schließt, der Fokus geht an den Auslöser zurück. `SheetOptions` sind große Auswahlzeilen (Radio oder Aktionsliste). |
| `NumberPadSearch`, `NumberPad` | Oben fixierte Suche mit „123“-Schalter: statt der Bildschirmtastatur erscheint ein angedockter Ziffernblock (3 × 4 Tasten, „Leeren“, „←“) nach Design X3 „Finden“. Gemeinsam nutzbar für andere Nummernsuchen (#288, Veranstaltungsmodus). |
| `MobileEntryRow`, `useLongPress` | Einheitliche Zeile: Nr., Name, Statuspunkt mit Status und Klasse, Symbole für Fehlendes. Antippen öffnet, langes Drücken (nur Touch, 500 ms, Bewegung bricht ab) startet die Auswahl; in der Auswahl ist die Zeile ein Kontrollkästchen. |
| `SelectModeBar` | Leiste „x ausgewählt“ mit „Fertig“, „Alle“ und den Sammelaktionen, ersetzt die Suche solange ausgewählt wird. |
| `FilterChips` | Chip für den Status-Wähler und entfernbare Filter. |
| `MobileRow` | Allgemeine kompakte Zeile für alle Listen außer Nennungen (Titel, eine Detailzeile, Wert rechts, Statuspunkt, optional langes Drücken und „…“-Menü). |
| `MobileSearch` | Fixierte Suche mit Platz für einen Filterknopf (mit Zähler aktiver Filter). |
| `DetailActionBar` | Leiste unten über der Navigation (Daumenbereich), reserviert ihre Höhe. |

## Verhalten

- **Fehlendes:** Symbole für Zahlung, Unterlagen und Haftverzicht (nur wenn es fehlt)
  und für Warnungen; jedes Symbol hat einen Sprechtext („Zahlung fehlt“). Die Abnahme
  vor Ort zählt nicht als fehlend. Quelle: `completionStates`.
- **Status:** der Chip „Status: …“ öffnet das Sheet (ersetzt die Reiter). Ein Status je
  Zeile wird über „…“ → „Status ändern“ im Sheet gewählt und läuft über denselben
  Handler wie in der Desktop-Liste (Bestätigung, Hinweis mit „Rückgängig“).
- **Filter und Sortierung:** ein Sheet mit denselben Feldern wie am Desktop
  (`EntryFilterFields`); Änderungen gelten sofort, „n Nennungen anzeigen“ schließt.
- **Auswahl:** keine Dauer-Kästchen. Wege: Menü „…“ der Liste → „Auswählen“, Menü „…“
  der Zeile → „Auswählen“ (Tastatur und Screenreader) oder langes Drücken. Sammelaktionen
  sind „Zulassen“ (mit Berechtigung) und „Drucken“ der Auswahl.
- **Drucken:** „Drucken“ und „Druckeinstellungen“ liegen im Menü „…“
  (`PrintDocuments presentation="menu"`).
- **Suche:** im Ziffernblock-Modus wird die Zahl als Suchtext an dieselbe Suche gegeben
  wie am Desktop (Teiltreffer in Start- und Wunschnummer).
- **Detail:** Die Seitenleiste „Aktionen“ entfällt. Unten stehen der nächste Schritt
  (zum Beispiel „Zulassen“) und „Weitere Aktionen“; das Sheet enthält alle übrigen
  Aktionen wie die Seitenleiste am Desktop, Ablehnen und Löschen bleiben bestätigungspflichtig.
  Ein Platzhalterbild erscheint nicht, ein echtes Fahrzeugfoto schon.

## Teil 2: Zahlungen, Übersicht, Tickets, Nachrichten

Gleiche Regel: nur unter `useCompactTouch()`, Desktop und Tablet bleiben unverändert.

- **Zahlungen** (`AdminPayments`): Der Reiterstreifen wird zum Chip „Bereich: …“ mit
  Auswahl-Sheet (Überblick, Offene Posten, Buchungen, Erstattungen, Fristen). Offene
  Posten, Buchungen und Erstattungen sind `MobileRow`-Zeilen mit Suche und Filter-Sheet
  (Anzahl der Treffer am Knopf, bei den Buchungen auch „CSV exportieren“). Eine Rechnung
  öffnet als Sheet; „Zahlung buchen“, „Erinnerung senden“ und „Rechnung stornieren“ stehen
  in dessen Fußzeile im Daumenbereich. Sammelaktionen laufen wie in Teil 1 über langes
  Drücken oder das Menü „…“.
- **Übersicht:** Die Phasenleiste zeigt dünne Segmente und eine Zeile „Phase 2 von 6:
  Nennung offen“; die sechs Beschriftungen bleiben für Screenreader. Kennzahlen stehen
  zweispaltig, lange Werte brechen um statt zu überlaufen.
- **Tickets:** Der Status-Filter ist ein Chip mit Auswahl-Sheet, Tickets sind
  `MobileRow`-Zeilen (Betreff, Status und Absender, Uhrzeit bzw. Datum, „n neu“). Im
  Ticket liegen „Antwort senden“ und „Status“ in der Leiste unten, die Formulare öffnen als
  Sheets. Das Portal der Teilnehmenden bleibt unverändert.
- **Nachrichten:** Empfänger sind ein Chip „Empfänger: n · k Filter“ mit Sheet; die
  Platzhalter-Knöpfe sind umbrechende Chips. „Nachricht senden“ und „Weitere Aktionen“
  (Entwurf verwerfen, Verifizierung erneut senden, Offene Zahlungen erinnern) stehen in der
  Leiste unten; der Postausgang besteht aus Zeilen mit Detail-Sheet und „Fehlgeschlagene erneut senden“.
- **Sheet-Fußzeilen:** Knöpfe in `.nb-sheet-actions` sind mindestens 44 px hoch und
  brechen bei Bedarf um. `SheetOption` kennt `disabled` (sichtbar, aber nicht wählbar).

## Barrierefreiheit

Sheets sind benannte modale Dialoge mit Fokusfalle; Escape und die Zurück-Geste schließen sie.
Jede Wisch- oder Langdruck-Aktion hat einen Weg über sichtbare Schaltflächen und Menüs.
Statusfarben stehen nie allein, der Status steht als Text in der Zeile. Alle Ziele sind
mindestens 44 px hoch.

## Prüfung

Komponententests liegen neben den Bausteinen, der Ablauf bei 390 px mit Touch in
`packages/app/e2e/mobile-entries.spec.ts` (inklusive Langdruck über die Touch-Pipeline),
Teil 2 in `packages/app/e2e/mobile-operations.spec.ts` (nur lesend auf den Demodaten, das
eine Ticket wird per API angelegt). Die Specs `payments-area`, `messages.smoke` verwenden
bei 390 px die Handy-Bedienung (Bereichs-Sheet statt Reiter, Aktionsleiste darf breiter als
der Editor sein).

## Offen (Teil 2 und später)

Wischgesten (Mail-App-Stil): `MobileRow` hat dafür noch keine Geste mit sauberem Gegenstück
auf Tastatur und Screenreader; jede Aktion ist deshalb vorerst über Menü, Sheet oder Leiste
erreichbar. Ein erklärendes Symbolverzeichnis für die Fehlt-Symbole; Zurück-Geste per Browser-Verlauf für iOS Safari.

## Variante A „Clean native“ ([#316](https://github.com/vinzenzgeisler/nennbox/issues/316))

Owner-Entscheidung 12.12.: Die Handy-Verwaltung folgt dem Entwurf „Variante A“ (Ablage der Entwürfe
`review/mobile-design-316/runde2`). Alles hängt an `.nb-admin-workspace[data-compact]`, das
`AdminWorkspace` unter `useCompactTouch()` setzt; Desktop und Tablet bleiben unverändert.
Teil 1 liefert Grundlagen, Nennungsliste und Nennungsdetail, Teil 2 die Inhalte der übrigen Ansichten.

Vorgaben des Owners: kein Beige oder Ivory und keine warmen Neutralen (Hintergrund `#f2f4f7`),
keine klassische Tab-Leiste, die Veranstaltung ist nicht dauerhaft sichtbar, keine Fülltexte, klarer
Kontrast und genau eine Hauptaktion.

**Regel für Hauptaktionen:** Auf Listen gibt es nur dann eine Hauptaktion, wenn sie der klar nächste
Schritt ist (zum Beispiel „Überfällige erinnern“ in einer auf überfällig gefilterten Liste). Sonst
bleibt der Platz frei. Die Nennungsliste hat deshalb keine dauerhafte Pille „Nachricht schreiben“:
„Nachricht an die angezeigten Nennungen“ steht im Listenmenü „…“ neben dem Titel, zusammen mit
Auswählen, Drucken und Druckeinstellungen. Im Auswahlmodus ersetzt eine Leiste unten die Tab-Leiste:
„Zulassen“ als Hauptaktion (falls berechtigt), „Nachricht“ und „Drucken“ als Nebenaktionen. Im
Nennungsdetail bleibt die kontextabhängige Hauptaktion (zum Beispiel „Unterlagen anfordern“),
„Nachricht schreiben“ steht dort im Aktions-Sheet.
