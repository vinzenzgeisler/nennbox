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
| `NumberPadSearch`, `NumberPad` | Suche mit „123“-Schalter: statt der Bildschirmtastatur erscheint ein angedockter Ziffernblock (3 × 4 Tasten, „Leeren“, „←“) nach Design X3 „Finden“. Seit Variante A öffnet der runde Such-Knopf der schwebenden Leiste den Suchmodus (Pille mit „123“ und „Fertig“). Gemeinsam nutzbar für andere Nummernsuchen (#288, Veranstaltungsmodus). |
| `MobileEntryRow`, `useLongPress` | Zeile in einer Inset-Gruppe: Nr., Name mit Status-Pille, Klasse, „Fehlt: …“ als Text (höchstens zwei Begriffe, dann „+ n“), Chevron. Kein „…“ je Zeile. Antippen öffnet, langes Drücken (nur Touch, 500 ms, Bewegung bricht ab) startet die Auswahl; in der Auswahl ist die Zeile ein Kontrollkästchen. |
| `SelectModeBar` | Kopf „Fertig · x ausgewählt · Alle“ oben, Sammelaktionen als Leiste unten (ersetzt die schwebende Leiste). |
| `FilterChips` | Chips mit Rahmen und ⌄ (Status, Sortierung); aktive Filter und die Suche stehen gefüllt mit × daneben. |
| `MobileRow` | Allgemeine kompakte Zeile für alle Listen außer Nennungen (Titel, eine Detailzeile, Wert rechts, Statuspunkt, optional langes Drücken und „…“-Menü). |
| `MobileSearch` | Fixierte Suche mit Platz für einen Filterknopf (mit Zähler aktiver Filter). |
| `DetailActionBar` | Aktionsleiste im Daumenbereich. Mit `edge` (Detailseite) ersetzt sie die schwebende Leiste am unteren Rand, sonst schwebt sie darüber. |
| `MobilePageHeader`, `FloatingNavigation`, `MobileSegment` | Großer Titel (32/38) mit schmaler Kopfzeile beim Scrollen, schwebende Glas-Leiste mit vier Zielen und Such-Knopf, Segment „Nachrichten \| Tickets“. Details unten. |

## Verhalten

- **Fehlendes:** „Fehlt: Startgeld · Unterlagen · Haftverzicht“ als Text in der Warnfarbe
  (nur was fehlt, bei mehr als zwei „+ n“, vollständig für Screenreader). Warnungen stehen
  als eigene Zeile; Doppelnennungen heißen kurz „Mögliche Doppelnennung“, ohne Ellipse. Die Abnahme vor Ort zählt nicht als fehlend. Quelle:
  `completionStates`. Die Symbole und ihre Legende entfallen.
- **Status:** der Chip „Status: …“ öffnet das Sheet (ersetzt die Reiter). Ein Status je
  Nennung wird in den Aktionen der Detailansicht gewählt und läuft über denselben Handler
  wie am Desktop (Bestätigung, Hinweis mit „Rückgängig“). Eine Zeile hat kein eigenes Menü.
- **Filter und Sortierung:** ein Sheet mit denselben Feldern wie am Desktop
  (`EntryFilterFields`); Änderungen gelten sofort, „n Nennungen anzeigen“ schließt.
- **Auswahl:** keine Dauer-Kästchen. Wege: Menü „…“ der Liste → „Auswählen“ (Tastatur
  und Screenreader) oder langes Drücken. Sammelleiste unten: „Zulassen“ als Hauptaktion (mit
  Berechtigung und zulassbarer Auswahl, „Zulassen (n)“), „Nachricht“ und „Drucken“. Ohne zulassbare Auswahl entfällt „Zulassen“; „Nachricht“ wird zur Hauptaktion.
- **Drucken:** „Drucken“ und „Druckeinstellungen“ liegen im Menü „…“
  (`PrintDocuments presentation="menu"`).
- **Suche:** der runde Knopf der Leiste öffnet den Suchmodus (auf anderen Ansichten
  „Suchen und springen“); danach bleibt der Begriff als Chip „Suche: …“ stehen. Im Ziffernblock-Modus wird die Zahl als Suchtext an dieselbe Suche gegeben
  wie am Desktop (Teiltreffer in Start- und Wunschnummer).
- **Detail:** Die Seitenleiste „Aktionen“ entfällt. Unten stehen eine kontextabhängige
  Hauptaktion und „Aktionen“; das Sheet enthält alle übrigen Aktionen wie die Seitenleiste am
  Desktop, Ablehnen und Löschen bleiben bestätigungspflichtig. Die Hauptaktion ist
  „Unterlagen anfordern“, solange Unterlagen fehlen und Nachrichten erlaubt sind, sonst der
  nächste Statusschritt (zum Beispiel „Zulassen“), sonst steht nur „Aktionen“ da. Der Kopf
  zeigt Zurück-Knopf, „Nr. · Klasse“ mit Status-Pille, den Namen als großen Titel und
  Fahrzeug mit Orga-Code. „Was fehlt“ führt nur Offenes auf (Unterlagen und Haftverzicht →
  Reiter „Unterlagen“, Startgeld → Aktionen); ohne Offenes entfällt die Liste. Ein
  Platzhalterbild erscheint nicht, ein echtes Fahrzeugfoto schon. Die Reiter haben auf dem
  Handy keine Zähler und passen ohne abgeschnittenen Text in die Breite. Eine mögliche
  Doppelnennung steht genau einmal unter „Was fehlt“ bzw. „Zu prüfen“: „Mögliche
  Doppelnennung · Nr. …“. Die Zeile öffnet die verknüpfte Nennung (bei mehreren einen
  Vergleich mit Links); die ausführlichen Warnkästen an den Feldern bleiben dem Desktop
  vorbehalten. Andere Warnungsarten bleiben unverändert.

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
die Ansichten von Variante A in `packages/app/e2e/mobile-design.spec.ts` (mit
`NENNBOX_DESIGN_EVIDENCE` entstehen die Screenshots für den Vergleich mit dem Entwurf),
Teil 2 in `packages/app/e2e/mobile-operations.spec.ts` (nur lesend auf den Demodaten, das
eine Ticket wird per API angelegt). Die Specs `payments-area`, `messages.smoke` verwenden
bei 390 px die Handy-Bedienung (Bereichs-Sheet statt Reiter, Aktionsleiste darf breiter als
der Editor sein).

## Offen (Teil 2 und später)

Wischgesten (Mail-App-Stil): `MobileRow` hat dafür noch keine Geste mit sauberem Gegenstück
auf Tastatur und Screenreader; jede Aktion ist deshalb vorerst über Menü, Sheet oder Leiste
erreichbar. Zurück-Geste per Browser-Verlauf für iOS Safari. Die Symbol-Legende ist mit
Variante A entfallen (Text statt Symbole).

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

### Rahmen und Bausteine (Teil 1)

- **Schwebende Leiste:** vier Ziele (Übersicht, Nennungen, Zahlungen, Nachrichten) als Glas-Pille, das aktive
  Ziel als tonale Pille mit Beschriftung, daneben der runde Such-Knopf; `env(safe-area-inset-bottom)`, mindestens
  30 px über dem Rand. Auf Detailseiten (`DetailActionBar` mit `edge`), im Auswahlmodus und im Suchmodus tritt die
  jeweilige Leiste an ihre Stelle. Zwischen 601 und 860 px mit Maus bleibt die bisherige Leiste.
- **Kopf:** kein Brand-Streifen, kein Breadcrumb. Der Titel (32/38) rollt beim Scrollen in eine schmale, unscharfe
  Kopfzeile (17/22). Das Profilbild (44-px-Ziel) steht auf den vier Hauptseiten oben rechts und bleibt in der
  schmalen Kopfzeile; Detailseiten haben stattdessen den runden Zurück-Knopf. Ansichten über das Konto-Sheet
  (Dokumente, Einstellungen) haben ebenfalls den Zurück-Knopf.
- **Konto-Sheet:** Name und Organisation bzw. Rolle als Kopf, „Veranstaltung wechseln“, „Dokumente“,
  „Einstellungen“ (nur Admin) und abgesetzt „Abmelden“. Der Veranstaltungswechsel steht zusätzlich als Kicker auf
  der Übersicht. Tickets sind das zweite Segment unter „Nachrichten“. Test: `mobileTabs.test.ts` belegt, dass jedes
  Ziel der Hauptnavigation vom Handy erreichbar bleibt.
- **Tokens:** `packages/ui/src/mobile-shell/mobile-tokens.css`, nur unter `.nb-admin-workspace[data-compact]`:
  kühle Neutrale (Hintergrund `#f2f4f7`), Inter 400/500/600, Steuerhöhe 44 px, Kontur 3,2 : 1.
- **Sheets:** das Panel ist von der ersten Bildzeile an deckend und gleitet nur per Verschiebung; nur der Hintergrund
  blendet ein. `prefers-reduced-motion` schaltet beides ab.
- **Nicht in Teil 1:** Übersicht, Zahlungen, Nachrichten und Einstellungen behalten ihre Inhalte aus #292 und
  bekommen nur Leiste, Kopf und Tokens. „Nachricht an die angezeigten Nennungen“ öffnet wie bisher die
  Nachrichtenansicht; die Vorbelegung der Empfänger mit den angezeigten Nennungen gehört zu Teil 2.

### Arbeitskorb erreichen

Der Arbeitskorb „Heute zu tun“ bleibt unter Übersicht über die schwebende Leiste erreichbar.
Das Schließen eines von dort geöffneten Details kehrt auf dem Handy zur Übersicht zurück.
Für anschließendes Filtern der Nennungsliste muss deshalb ausdrücklich „Nennungen“ in der
Leiste gewählt werden. Der Browser-Test `workbasket.smoke.spec.ts` belegt den kompletten
Ablauf einschließlich Vorschau und Detail; `mobile-design.spec.ts` prüft zusätzlich die
Erreichbarkeit des Arbeitskorbs sowie aller bisherigen Navigationsziele.

### Visueller Abgleich und Restumfang

Die sechs Gegenüberstellungen `vergleich-{nennungen,nennungen-gescrollt,nennung,uebersicht,offene-posten,rechnung}.png`
liegen unter `.openclaw/evidence/` (lokale, nicht eingecheckte Belege). Sie werden mit
`NENNBOX_DESIGN_EVIDENCE` aus `mobile-design.spec.ts` und dem lokalen Vergleichsskript erzeugt.

Beim Bildvergleich verbleiben folgende Unterschiede:
- Die Nennungsliste zeigt reale zusätzliche Fehlgründe und Doppelnennungen, mehr Zeilen pro Seite
  und die vorhandene Seitennavigation. Sortierung und Demo-Feldwerte unterscheiden sich vom Entwurf.
  Die dauerhafte Nachrichten-Pille entfällt bewusst nach Owner-Entscheidung; Listenmenü und Profil
  kommen hinzu. Der Browser liefert keine gezeichnete iOS-Statusleiste oder Home-Indikator.
- Das Nennungsdetail zeigt die vollständigen vorhandenen Fahrerfelder mit Bearbeiten und
  E-Mail-Bestätigung statt der drei exemplarischen Entwurfsfelder. Die Doppelnennung steht genau
  einmal als eigene antippbare Zeile oben; Reiter haben keine Zähler oder Ellipsen.
- Teil 2 gestaltet den Inhalt der Übersicht (kompakte Arbeitskorb-Gruppen statt ausführlicher
  Vorschau, kein Fülltext), Offene Posten (Inset-Gruppen, Filter und kontextabhängige Hauptaktion)
  und Rechnung (kompakte Zusammenfassung, Zeilen und gestapelte Aktionen) um.
- Zu Teil 2 gehören außerdem Kontoauszug, Kasse, Nachrichten/Tickets und Einstellungen sowie
  Empfänger-Vorbelegung für Nachrichten an die angezeigten bzw. ausgewählten Nennungen.
  Die Nachrichten-Einstiege navigieren derzeit nur in die Nachrichtenansicht; die Vorbelegung
  ist nicht Bestandteil von Teil 1. Weitere funktionslose neue Steuerelemente wurden nicht gefunden.
