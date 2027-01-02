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
| `BottomSheet`, `SheetOptions` | Modales Sheet (natives `<dialog>`): Fokusfalle (Tab bleibt im Sheet), Escape und Zurück-Geste (`cancel`-Ereignis) schließen, Tipp auf den Hintergrund schließt, der Fokus geht an den Auslöser zurück. Wischen nach unten an Griff/Kopfbereich folgt dem Finger und schließt ab 96 px oder bei schnellem Wischen, sonst Rückfederung (bei reduzierter Bewegung ohne Animation). Solange ein Sheet offen ist, ist der Body-Scroll gesperrt (iOS-sicher) und das Sheet scrollt mit `overscroll-behavior: contain`. `SheetOptions` sind große Auswahlzeilen (Radio oder Aktionsliste). |
| `NumberPadSearch`, `NumberPad` | Suche mit optionalem „123“-Schalter: statt der Bildschirmtastatur erscheint ein angedockter Ziffernblock (3 × 4 Tasten, „Leeren“, „←“) nach Design X3 „Finden“. Nur die Kasse vor Ort nutzt ihn noch. Die Nennungsliste nutzt ihn nicht mehr (Owner-Entscheid 02.01., #487): der runde Such-Knopf öffnet den Suchmodus mit Systemtastatur (Pille mit „Fertig“), Startnummern werden als Text getippt. |
| `MobileEntryRow`, `useLongPress` | Zeile in einer Inset-Gruppe: Nr., Name mit Status-Pille, Klasse, „Fehlt: …“ als Text (höchstens zwei Begriffe, dann „+ n“), Chevron. Kein „…“ je Zeile. Antippen öffnet, langes Drücken (nur Touch, 500 ms, Bewegung bricht ab) startet die Auswahl; in der Auswahl ist die Zeile ein Kontrollkästchen. |
| `SelectModeBar` | Kopf „Fertig · x ausgewählt · Alle“ oben, Sammelaktionen als Leiste unten (ersetzt die schwebende Leiste). |
| `FilterChips` | Chips mit Rahmen und ⌄ (Status, Sortierung); aktive Filter und die Suche stehen gefüllt mit × daneben. |
| `MobileRow` | Allgemeine kompakte Zeile für alle Listen außer Nennungen (Titel, eine Detailzeile, Wert rechts, Statuspunkt, optional langes Drücken und „…“-Menü). |
| `MobileSearch` | Fixierte Suche mit Platz für einen Filterknopf (mit Zähler aktiver Filter). |
| `DetailActionBar` | Aktionsleiste im Daumenbereich. Mit `edge` (Detailseite) ersetzt sie die schwebende Leiste am unteren Rand, sonst schwebt sie darüber. |
| `MobilePageHeader`, `FloatingNavigation`, `MobileSegment` | Großer Titel (32/38) mit schmaler Kopfzeile beim Scrollen, schwebende Glas-Leiste mit vier Zielen und Such-Knopf, Segment „Nachrichten \| Tickets“. Details unten. |

## Verhalten

- **Seitentitel:** „Nennungen“ ist in der eingebetteten Liste auf Desktop und Handy genau eine Überschrift. Die Listenregion verweist mit `aria-labelledby` auf die h1 der Shell (`admin-page-title`). Nur ohne Shell-Titel, etwa in der eigenständigen Ansicht oder geöffneten Detailansicht, rendert die Liste ihre eigene Überschrift.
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
  „Fertig“ ist ein tertiärer Textknopf mit mindestens 44 px Zielhöhe.
- **Drucken:** „Drucken“ und „Druckeinstellungen“ liegen im Menü „…“
  (`PrintDocuments presentation="menu"`).
- **Suche:** der runde Knopf der Leiste öffnet den Suchmodus (auf anderen Ansichten
  „Suchen und springen“); danach bleibt der Begriff als Chip „Suche: …“ stehen. Auch eine getippte Startnummer geht als Suchtext an dieselbe Suche wie am Desktop (Teiltreffer in Start- und Wunschnummer).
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
  vorbehalten. Andere Warnungsarten bleiben unverändert. Offene Änderungsanfragen
  erscheinen je Feld als Zeile „Änderungsanfrage · Feld“ in derselben Box, bei
  mehreren mit Anzahl. Die Zeile öffnet das vorhandene BottomSheet mit Bisher/Beantragt
  und Übernehmen/Ablehnen (Ablehnung weiterhin mit Begründung). Nach der Entscheidung
  werden Zeilen, Anzahl und Verlauf aktualisiert; entschiedene Anfragen und der
  frühere separate Block unter den Daten entfallen. Desktop nutzt denselben Ablauf.

### Detailkarten

Fahrer, Fahrzeug, Beifahrer und Ersatzfahrzeug nutzen `AppSection appearance="card"` aus `packages/ui`, mit `FieldGrid`/`FieldItem` für Beschriftung und Wert. Beifahrer bleiben auch ohne Angaben als kompakte Karte sichtbar. Ihr Status nutzt `AppStatusPill`; Abschluss- oder Linkdatum steht getrennt und dezent darunter. Die Daten ergänzt weiterhin der Beifahrer über seinen persönlichen Link; die Verwaltung erhält keinen funktionslosen Bearbeiten-Knopf. Verlauf, letzte interne Notiz und Unterlagen/Zahlung verwenden denselben Kartenrahmen.

## Teil 2: Zahlungen, Übersicht, Tickets, Nachrichten

Gleiche Regel: nur unter `useCompactTouch()`, Desktop und Tablet bleiben unverändert.

- **Zahlungen** (`AdminPayments`): Der Reiterstreifen wird zum Chip „Bereich: …“ mit
  Auswahl-Sheet (Überblick, Offene Posten, Buchungen, Erstattungen, Fristen). Offene
  Posten, Buchungen und Erstattungen sind `MobileRow`-Zeilen mit Suche und Filter-Sheet
  (Anzahl der Treffer am Knopf, bei den Buchungen auch „CSV exportieren“). Eine Rechnung
  öffnet als Sheet; „Zahlung buchen“, „Erinnerung senden“ und „Rechnung stornieren“ stehen
  in dessen Fußzeile im Daumenbereich. Sammelaktionen laufen wie in Teil 1 über langes
  Drücken oder das Menü „…“.
- **Übersicht:** „Heute zu tun“ zeigt „Zu prüfen“ als Inset-Gruppe. Eine Doppelnennung
  ist genau eine Zeile pro Paar, gefolgt von überfälligen Zahlungen und offenen Tickets.
  Weitere Arbeitskorb-Gruppen und ihre bestätigten Sammelaktionen bleiben erreichbar.
  Phasenleiste, Datum und erklärende Fülltexte entfallen nur auf dem Handy.
- **Tickets:** Der Status-Filter ist ein Chip mit Auswahl-Sheet, Tickets sind
  `MobileRow`-Zeilen (Betreff, Status und Absender, Uhrzeit bzw. Datum, „n neu“). Im
  Ticket liegen „Antwort schreiben“ und „Status ⌄“ in der Leiste unten, die Formulare öffnen als
  Sheets. Das Portal der Teilnehmenden bleibt unverändert.
- **Nachrichten:** Empfänger sind ein Chip „Empfänger: n · k Filter“ mit Sheet; die
  Platzhalter öffnen über „Platzhalter einfügen“ ein Sheet. „Nachricht senden“ und „Weitere Aktionen“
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
- **Inhalte (Teil 2):** Übersicht, Zahlungen, Nachrichten/Tickets und Einstellungen verwenden dieselben
  Gruppen, Zeilen, Pillen, Sheets und Köpfe. Nachrichten aus der Nennungsliste übernehmen die angezeigten
  bzw. ausgewählten IDs; ein bereits bearbeiteter Entwurf wird nicht still überschrieben.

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
- Die Übersicht zeigt weitere reale Arbeitskorb-Gruppen unter den priorisierten Aufgaben. Der Entwurf
  zeigt nur ein Beispiel; Unterlagen anfordern, Listenöffnung und Freigaben bleiben erreichbar.
- Zahlungsüberblick, Buchungen, Erstattungen, Fristen, Kontoauszug und Kasse nutzen denselben kühlen
  Gruppenstil. „Überfällige erinnern“ erscheint nur im Filter Überfällig und fragt in einem Sheet nach, bevor E-Mails gehen. Rechnungen führen mit dem
  offenen Betrag; leere Abschnitte entfallen, Buchungs-/Erstattungsdaten werden nicht versteckt.
- Nachrichten behalten echte Versandprüfung, Anhänge und Entwurfsschutz; Platzhalter stehen im Sheet.
  Der Postausgang ist eine Gruppe. Tickets zeigen Status-Pillen und eine einzige Überschrift;
  Rechtstext-Hinweis, Aktualisieren und dekorative Quadrat-Knöpfe entfallen auf dem Handy.
- Einstellungen und Dokumente sind Gruppen mit Chevron. Unterseiten haben denselben Kopf mit
  lokalem Zurück-Ziel; Einstellungen aus dem Konto-Sheet bleiben administrativen Rollen vorbehalten.
- Demo-Feldwerte und Anzahl realer Aufgaben weichen von den Musterseiten ab. Keine gezeichnete
  iOS-Statusleiste oder Home-Indikator. Es werden keine funktionslosen Attrappen übernommen.

### Prüfung Teil 2

Gezielte Tests für Paar-Zusammenfassung, Nachrichten-Einstiege/Empfänger, Gruppen und Unterseiten
liegen neben den jeweiligen Komponenten. `mobile-operations.spec.ts` erwartet auf dem Handy keine
Phase mehr, sondern den erreichbaren Arbeitskorb. Desktop-Erwartungen bleiben unverändert.
Vergleiche je Ansicht liegen lokal in `.openclaw/evidence/vergleich-*.png` (Entwurf | Umsetzung,
bei Ansichten ohne Vorlage Vorher | Nachher). Die Abschlussläufe stehen im PR-Bericht.

## Abschlussrunde (#316, schließt #310)

- Zahlungsbereiche öffnen auf dem Handy als Unterseiten mit großem Titel und Zurück-Knopf.
  Der Bereich-Chip entfällt; Kontoauszug, Fristen und Kassenabschlüsse bleiben als Gruppenzeilen
  im Zahlungsüberblick erreichbar. Die Kasse verwendet denselben Unterseitenkopf.
- Offene Posten: Suche über den runden Suchknopf der Leiste; Anzeige, Filter und Sortierung teilen
  ein Sheet. Das Menü zur Auswahl liegt im Kopf, nicht in einer eigenen leeren Zeile.
- Tickets: Neue Frage liegt im Listenmenü. Unzugeordnete E-Mails sind eine Gruppenzeile mit
  Anzahl und Chevron und öffnen ein Sheet; im Ticketdetail entfällt dieser Listeneinstieg.
- Nachrichten: kein leerer Abschnittskopf zwischen Empfänger-Chip und Betreff; klare Feldabstände.
  Rechnungen haben ein linksbündiges Label-Wert-Raster und verlinkte Nennungszeilen mit Chevron.
- Auswertung ist auf Übersicht und Zahlungsüberblick als Gruppenzeile erreichbar. Kennzahlen,
  Klassenbelegung, Zahlungsarten und tägliche Eingänge bleiben auf Unterseiten erhalten.
- Wischen auf Nennungen: rechts Zulassen (nur bei Berechtigung und erlaubtem Übergang), links
  Mehr. Offene Posten: rechts Zahlung buchen. Die Geste legt nur einen antippbaren Knopf frei;
  sie ändert keine Daten. Dieselben Aktionen stehen im Menü, vollständig per Tastatur erreichbar.
  Vertikales Scrollen und Langdruck bleiben erhalten, Escape schließt die freigelegte Aktion.
- Browser-Zurück schließt zunächst das oberste Sheet, danach die Unterseite. Der sichtbare
  Zurück-Knopf bleibt als gleichwertiges Gegenstück vorhanden.
- Anmeldung und Zugangslink-Anforderung: kühl, große Überschrift und volle Feld-/Knopfbreite
  auf dem Handy, keine Quadrat-Glyphe; öffentliche Markenfarben bleiben erhalten. Codefelder
  verwenden `inputMode="numeric"` und `autoComplete="one-time-code"`.

Die Handy-Tests folgen den Gruppen-Unterseiten statt dem bisherigen Bereich-Sheet. Neu werden
Sucheinstieg, Gesten ohne Datenänderung, Menüalternativen und Browser-Zurück geprüft; Desktop-
Erwartungen bleiben unverändert. Ein physischer iOS-/Android-Gerätetest ist zusätzlich zur
Touch-Emulation erforderlich und wird nicht als durch Chromium ersetzt dargestellt.

Änderungsanfragen prüft `entry-change-requests.destructive.spec.ts` (Übernehmen am
Desktop, Ablehnen auf dem Handy, aktualisierte Anzahl und Verlauf). Ein gezielter
lokaler Lauf zusammen mit `participant-rest.spec.ts` verwendet `--no-deps --workers=1`,
damit keine weiteren Specs über Projektabhängigkeiten starten.

Die kompakte Zahlungsbuchung verwendet den vorhandenen FormDialog mit optionaler
BottomSheet-Hülle. Browser-Zurück schließt zunächst die Buchung, danach die
Rechnung und erst danach die Zahlungsunterseite; Desktop-Dialoge bleiben gleich.

## Einrichtung am Computer (#331)

Unter `useCompactTouch()` ersetzt ein navigationsfreier Hinweis die erste Einrichtung
bei leerer Veranstaltungsliste sowie den Assistenten für weitere Veranstaltungen.
Nur Administratoren sehen die kopierbare App-Adresse und den Mail-Knopf; andere
Rollen sehen „Dein Verein richtet NENNBOX gerade ein.“. Bestehende Veranstaltungen
bleiben erreichbar; beim Anlegen einer weiteren Veranstaltung führt Zurück dorthin.
Desktop bleibt unverändert. Der vorhandene Mailtyp `message-campaign` versendet
einen festen Betreff und den kanonischen App-Link im bestehenden Mail-Layout,
ohne Token, nur an die verifizierte Adresse des angemeldeten Administrators.
Ein persistenter, installationsübergreifender Budgetzähler erlaubt eine Mail pro
Minute und Identität/Organisation. Rollenprüfung erfolgt zusätzlich in der Datenbank.
