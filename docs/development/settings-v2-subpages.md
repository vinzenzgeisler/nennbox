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
