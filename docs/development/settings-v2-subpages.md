# Einstellungen V2: weitere Unterseiten (#396)

Die vorhandenen Formulare bleiben erhalten. Die Anpassungen verwenden ausschließlich
bestehende Komponenten aus `@nennbox/ui` und vorhandene Stack-Klassen; neue CSS-Regeln,
Funktionen oder Änderungen an Endpunkten und Berechtigungen sind nicht enthalten.

## Strukturelle Anpassungen

- **ClubSettings:** Zwei beschreibende `AppSection`-Gruppen trennen Name/Anschrift
  von rechtlichen Links. Die zusätzlichen Texte liegen im vorhandenen DE/EN-Helper.
  Das gemeinsame Formular und seine Speicheraktion bleiben unverändert.
- **LegalTextsSettings:** Der einblendbare Vorlagenvergleich erhält einen benannten,
  beschreibenden Abschnitt; beide schreibgeschützten Texte bleiben im Zweispaltenraster.
- **TeamView:** Der individuelle Seitenkopf wird durch `AppSection` mit bestehender
  Beschreibung und `AppActions` für die Einladung ersetzt. Mitglieder, Einladungen,
  Verlauf und alle Dialoge bleiben unverändert.
- **ParticipantNotificationSettings:** Der äußere Bereich und die Sprach-Fieldsets
  verwenden den vorhandenen Stack-Abstand. Die Speicheraktion ist als primär markiert;
  Sprachgruppen, Nachrichtentypen und Aktivierung bleiben vollständig erhalten.
- **DomainSettings:** Die bestehende erneute Statusprüfung steht in `AppActions`
  statt in einem unbenannten Layout-Div. Status und Serveranleitung bleiben erhalten.
- **PrintSettingsEditor:** Beschreibende Abschnitte gliedern Haftverzicht und
  Stempelkarte. Die bisherigen Fieldsets für Stationen und Felder bleiben erhalten;
  die gemeinsame Speicheraktion ist als primär markiert.
- **SecuritySettings:** Passkeys und Geräte verwenden `AppSection` statt eigener
  Abschnittsköpfe. Der unmittelbar eingebundene Helper `PasswordSettings` folgt
  demselben Muster. Bestehende lokalisierte Beschreibungen, Step-up, Umbenennen,
  Entfernen, Sitzungsverwaltung und die Teilansichten bleiben unverändert.
- **EventDocumentSettings:** Jeder Unterlagentyp wird als benannte `AppSection`
  mit kurzer Beschreibung statt als `FormItem`-Hülle dargestellt. Die einzelnen
  Feldbeschriftungen, Schlüssel, Anforderungen und Speicheraktionen bleiben erhalten.
- **RegistrationConsentSettings:** Die bestehenden Einzelabschnitte erhalten eine
  Beschreibung zur Zuordnung über Schlüssel/Sprache und zur Zustimmungspflicht.
  Versionsbildung, Hinzufügen, Entfernen und Speichern ändern sich nicht.

## Fokussierte Prüfung des ersten Teilschnitts

- Struktur-Assertions für die Feldzuordnung in ClubSettings und PrintSettingsEditor
  ergänzen deren bestehende Speichertests.
- 10 gezielte Vitest-Dateien bestanden mit insgesamt 55 Tests: ClubSettings,
  LegalTextsSettings, TeamView, ParticipantNotificationSettings, DomainSettings,
  PrintSettingsEditor, SecuritySettings, PasswordSettings,
  RegistrationConsentSettings und documentTypeModel. Schnitt 2 ergänzt eine
  eigene Komponenten-Spec für EventDocumentSettings samt Speicherprüfung.
- Dieser erste Teilschnitt wurde nur dateibezogen geprüft. Die nachfolgenden
  integrierten Gates und Bildnachweise sind separat unten dokumentiert.

## Übersicht, Formular und Zahlungen

- Desktop: das vorhandene `AppSettingsNav` steht auch in der Übersicht; mobil
  weiterhin eine einfache Bereichsliste ohne zusätzliches Untermenü. Die
  Verwaltungs-Shell wird nicht geändert. Suche und alle bisherigen Ziele bleiben.
- Gruppierte Übersichtskarten verwenden `AppSettingsList` und die bestehende,
  um optionalen Status ergänzte `AppSettingsCard`. Der Katalog zeigt beide
  interaktiv. App-CSS enthält für diese Seite nur noch das Gruppenraster.
- Formular: Fahrerfelder zuerst, weitere Felder, Änderungsrechte, eigene Fragen,
  Erscheinungsbild und Vererbung in Library-Disclosures. Feldsuche öffnet deren
  geschlossene Vorfahren. Organisation/Veranstaltung, alle bisherigen Feldmodi,
  Features und Einwilligungen bleiben erhalten. Nur Name/E-Mail sind als
  unveränderliche Basisfelder gekennzeichnet. Die bisherigen Hersteller-/Modell-
  Regeln bleiben editierbar, obwohl die öffentliche Ansicht beide weiterhin als
  Pflichtfelder behandelt. Keine fachliche Korrektur dieser Bestandsabweichung.
- Live-Vorschau: bestehende öffentliche Feldbausteine, lokale Eingaben einschließlich
  eigener Fragen und ohne Upload-Aufrufe; kein Absenden. Die Vorschau zeigt mehr
  Felder als der illustrative Entwurf.
- Zahlungsarten: Überweisung, Onlinezahlung und Kasse vor Ort als beschriebene
  Abschnitte mit Status. Stripe-Details, Erstattungsregeln, Bankdaten und Vererbung
  bleiben erhalten. Bargeld/Terminal sind weiterhin **ein** bestehendes Flag; keine
  neuen getrennten Schalter, Teilnehmertext-Konfiguration oder Platzhalterlinks.
- Bewusste Entwurfsabweichung: echte Daten/Verfügbarkeit statt illustrativer
  Aktivzustände; keine neue Zahlungsfachlichkeit. Sekundärbereiche sind erreichbar
  statt wie im gezeichneten Ausschnitt ausgelassen.

Der Browser-Selektor der Suchergebnisliste wechselt mechanisch von der entfernten
App-Klasse `.nb-settings-rows` zur Library-Klasse `.nb-app-settings-list`; die
vorhandenen Abstands-, Zähler- und Breadcrumb-Assertions bleiben erhalten.

## Schnitt 2

- Alle übrigen Editoren verwenden gemeinsame `AppView`-/`AppSection`-Karten:
  Unterlagen, Teilnehmerbereich, Druck, E-Mail-Vorlagen, Vereinsdaten, Rechtstexte,
  Team & Rollen, Domain, Sicherheit, Module und Nennungsablauf. Bestehende
  Status-, Sprach-, Formular-, Dialog- und Rechtezustände bleiben erhalten.
- `AppSettingsEditor` und `AppSettingsFields` sind neue Library-Bausteine mit
  Unit-Test und interaktivem Katalogbeispiel. Die Editorbreite entscheidet per
  Container Query über die Vorschau-Spalte; mobil stehen Fahrerfelder, Vorschau
  und Sekundärfelder in dieser Reihenfolge. Die Gruppenüberschrift steht vor der
  Feldkarte. Die zusätzliche Formularüberschrift entfällt im mobilen Seitenkopf.
- `SettingsNavigation` ergänzt die vorhandenen Library-Menülinks um die
  ausgelagerten Ziele und bleibt auch bei Modulen sichtbar. Eckdaten und Ablauf
  behalten ihr vorhandenes fachliches Untermenü, ohne doppelte Navigationsspalte.
  Es ist ausschließlich Inhaltsnavigation;
  Verwaltungs-Kopf, Hauptnavigation, mobile Leiste und Shell-CSS bleiben gleich.
  Module bleiben ohne Verwaltungsberechtigung verborgen.
- Teilnehmerbereich: passende Überschrift und Änderungsrechte zuerst; alle
  bisherigen übrigen Konfigurationsbereiche bleiben auf derselben Seite erhalten.
- Zahlungsarten: ein Status je Karte statt doppelter Statuszeilen. Kasse vor Ort
  bleibt ein gemeinsames Flag für Bargeld/eigenes Terminal. Kein erfundener
  Teilnehmertext-Editor, keine Attrappen und keine neue Zahlungsfachlichkeit.
- Kleine Feature-Kompositionen für Formularaktionen, Team-Ladezustand und
  Geräteliste halten die bestehenden Dateilimits ein. Keine neuen Abhängigkeiten.

### Verbindlicher Entwurf und verbleibende Unterschiede

Die Quellen aus `design-1227/admin/` wurden im Browser gerendert und gemeinsam mit
Bestand und echter Umsetzung in vier JPEG-Montagen verglichen (maximal 1200 px,
vier direkte Bildansichten). Die mobile Doppelüberschrift und die zu spät
platzierte Vorschau wurden danach korrigiert; die Montagen wurden aktualisiert,
ohne zusätzliche Bildansichten. Am 29.12. wurden die aktuellen Browseraufnahmen
erneut in vier JPEG-Montagen (maximal 1200 px, Bestand | Entwurf | Umsetzung)
verglichen und viermal direkt angesehen. Die abschließende Produktabnahme bleibt
beim Lead.

- Echte Organisations-/Veranstaltungswerte statt illustrativer Feldmodi und
  Aktivzustände. Die Demo-Kasse wird nicht für ein Bild dauerhaft eingeschaltet.
- Vorhandene Library-Typografie, Radien, segmentierte Schalter und Abstände
  statt separat nachgebauter Entwurfs-CSS. Der Feldmodus bleibt ein echtes Radio.
- Die Vorschau enthält weiterhin alle tatsächlichen Felder und eigenen Fragen,
  nicht nur den gezeichneten Ausschnitt. Die Fahrzeugvorschau ist aufklappbar.
- Vererbung, Warnungen, Erstattungen, Einwilligungen und weitere Editoren bleiben
  vorhanden und machen die Seite länger als den illustrativen Entwurf.
- Das Untermenü enthält auch Eckdaten, Ablauf und (berechtigt) Module; diese
  vorhandenen Ziele werden nicht auf den engeren gezeichneten Menüstand reduziert.
- Keine funktionslosen neuen Bedienelemente; die Vorschau speichert/übermittelt
  nichts und lädt keine Dateien hoch. Alle Speichern-/Verwerfen-/Feld-/Menüaktionen
  bleiben mit der bestehenden Implementierung verbunden.

### Testauswahl ohne Hook-Umgehung

Die Owner-Vorgabe erlaubt lokal nur geänderte Specs; der gemeinsame unveränderte
Pre-push-Hook ruft jedoch `npm test` ohne Argumente auf. Deshalb akzeptiert die
Vitest-Konfiguration lokal optional `NENNBOX_TEST_FILES` als JSON-Array exakter,
existierender `packages/**/*.test.ts(x)`-Dateien. Leere/ungültige Auswahlen brechen
ab. Ohne Variable gilt die bisherige Auswahl; in CI wird die Variable ignoriert.
So laufen reguläre Format-, Lint-, Typ-, Boundary- und gezielte Test-Gates mit
aktivem Hook; weder Hookänderung noch `--no-verify` sind nötig.

Alle Teständerungen in Schnitt 2 sind zusätzliche Struktur-, Karten-, Reihenfolge-,
Navigations-, Rechte- und Kassenmodus-Assertions. Bestehende Erwartungen wurden
nicht entfernt oder abgeschwächt. Ein explizites Warten auf die geladene Shell
verhindert das Rennen zwischen Desktop-Picker und mobiler Konto-Navigation. Der
neue Unterlagen-Mock verwendet den korrekten Literaltyp für leere Feldfehler.

## Abschlussprüfung nach Übernahme des WIP (29.12.)

- Der übernommene Stand bestand Format, Lint, Typecheck und 24 geänderte
  Unit-Specs mit 116 Tests. Der reguläre Push bestand zusätzlich die unveränderten
  Boundary- und Pre-push-Gates. Keine vollständige lokale Unit-Suite.
- Browserauswahl: `settings-search-layout`, `form-configuration`,
  `admin-profile-settings`, `settings-subpages`, jeweils mit `--no-deps`,
  `--workers=1`, `--reporter=dot` und der Lane-Sperrdatei. Ohne `--no-deps`
  zog Playwright über das destructive-Projekt unerwünschte Abhängigkeiten hinzu;
  dieser erste Lauf wurde abgebrochen, nicht als bestandene Prüfung gezählt.
- Der gefilterte Lauf ergab 9 bestandene und 2 fehlgeschlagene Prüfungen.
  Ursache 1: Die Ablaufansicht behält absichtlich das ausgeblendete Eckdatenformular
  im DOM. Die neue Unterseiten-Spec prüft nun die benannte aktive Region
  „Nennungsablauf“ statt des ersten (unsichtbaren) Abschnitts. Sichtbarkeit,
  Navigation, URL, aktive Menümarkierung und Überlauffreiheit bleiben verlangt.
  Ursache 2: Lange Rechtstext-Aktionsbeschriftungen liefen auf 390 px über.
  `packages/ui` begrenzt und umbricht jetzt Buttons ausschließlich in
  `AppView`-Inhaltsaktionen; die Shell-Buttonregeln bleiben unverändert.
  Ein CSS-Vertragstest und eine funktionierende Zurücksetzen-Aktion im Katalog
  sichern den Library-Fix. Beide betroffenen Browserprüfungen bestanden danach.
- Die vier Bildansichten bestätigen den erhaltenen Verwaltungs-Kopf, die
  Hauptnavigation und die bekannte Untermenüoptik. Zusätzliche Abweichungen zur
  Vorlage: erklärender Vererbungsstatus unter der Bereichsauswahl, vollständige
  Basisfelder vor den konfigurierbaren Vorschaufeldern sowie später sichtbare
  Speicher-/Erstattungsaktionen wegen der erhaltenen vollständigen Editoren.
  Keine funktionslosen neuen Bedienelemente.
- App-CSS gegenüber dem integrierten main: **3697 → 3653 Zeilen**,
  px-Vorkommen **131 → 129**. Die Baseline wurde nicht angehoben; der
  Überlauffix liegt ausschließlich in der UI-Library.

### Admin-Formular-Vorschau

Die veranstaltungsbezogene Vorschau blendet „Zwischenspeichern“ vollständig aus,
statt eine wirkungslose Aktion anzubieten. Die bestehende Sperre in den Aktionen
bleibt zusätzlich erhalten: kein Entwurf, Upload, Versand oder finale Nennung.
`event-form-preview.spec.ts` prüft bei 390 px auf jedem Schritt genau eine
Hauptaktion sowie sichtbare, getrennte Schaltflächen ohne horizontalen Überlauf.

### CI-Integrationsverträge

Die erste vollständige CI des integrierten Stands bestand alle 13 übrigen Jobs;
`community-smoke` zeigte zwei weitere strukturelle Integrationsverträge auf:

- Unterlagentypen behalten ihre ursprüngliche benannte `group`-Semantik auch
  innerhalb der gemeinsamen AppSection-Karten. Der Produktcode stellt diese
  Semantik wieder her; Unit-Test und Browser-Spec prüfen zusätzlich Gruppenrolle
  und sichtbare Kartenüberschrift. Die bestehende Aktivierungs-, Speicher-,
  Listenaktualisierungs- und Reload-Prüfung wurde nicht geändert.
- `event-setup` öffnet vor der Blutgruppen-Konfiguration den neuen
  „Notfall und Gesundheit“-Disclosure. Feldmodus, Pflichtattribut der Vorschau,
  Speicherung und der anschließende echte öffentliche Nennungsablauf werden
  weiterhin unverändert verlangt.

Der gezielte isolierte Nachtest ausschließlich für die beiden geänderten Specs
`documents-ui` und `event-setup` bestand **4/4 Prüfungen**; der ergänzte
Unterlagen-Komponententest bestand ebenfalls. Keine zusätzliche Bildansicht,
keine App-CSS-, Endpunkt- oder Berechtigungsänderung.
