# Verwaltung auf dem Handy

Teil 1 von [#292](https://github.com/vinzenzgeisler/nennbox/issues/292): Nennungsliste
und Detailansicht. Ziel ist „schnell nachschauen und handeln“; die Desktop-Ansichten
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

## Barrierefreiheit

Sheets sind benannte modale Dialoge mit Fokusfalle; Escape und die Zurück-Geste schließen sie.
Jede Wisch- oder Langdruck-Aktion hat einen Weg über sichtbare Schaltflächen und Menüs.
Statusfarben stehen nie allein, der Status steht als Text in der Zeile. Alle Ziele sind
mindestens 44 px hoch.

## Prüfung

Komponententests liegen neben den Bausteinen, der Ablauf bei 390 px mit Touch in
`packages/app/e2e/mobile-entries.spec.ts` (inklusive Langdruck über die Touch-Pipeline).

## Offen (Teil 2 und später)

Wischgesten, Zahlungen (#285), Übersicht (#286), Tickets, Nachrichten; ein erklärendes
Symbolverzeichnis für die Fehlt-Symbole; Zurück-Geste per Browser-Verlauf für iOS Safari.
