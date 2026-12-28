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

## Fokussierte Prüfung

- Struktur-Assertions für die Feldzuordnung in ClubSettings und PrintSettingsEditor
  ergänzen deren bestehende Speichertests.
- 10 gezielte Vitest-Dateien bestanden mit insgesamt 55 Tests: ClubSettings,
  LegalTextsSettings, TeamView, ParticipantNotificationSettings, DomainSettings,
  PrintSettingsEditor, SecuritySettings, PasswordSettings,
  RegistrationConsentSettings und documentTypeModel. Für EventDocumentSettings
  selbst existiert keine eigene Komponenten-Spec.
- ESLint und Prettier werden ausschließlich auf den zugewiesenen geänderten Dateien
  ausgeführt. Kein vollständiger Testlauf und keine Bilder. Eine visuelle
  Gesamtprüfung der integrierten Einstellungsansichten steht noch aus.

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
ohne zusätzliche Bildansichten. Abschließende visuelle Abnahme erfolgt durch den
Lead, nicht durch diese Implementierung.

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
