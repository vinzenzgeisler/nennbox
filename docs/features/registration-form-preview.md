# Veranstaltungsbezogene Formular-Vorschau

Unter **Einstellungen → Formular** öffnet die Hauptaktion bei veröffentlichten
Veranstaltungen (Status `open`) das öffentliche Formular. Bei Entwürfen,
geschlossenen, abgeschlossenen und archivierten Veranstaltungen öffnet
**Formular-Vorschau** das echte Nennformular in einem neuen Tab.
Auf dem Handy steht die Aktion unter dem Beschreibungstext.

Die Vorschau nutzt gespeicherte Einstellungen: Klassen, Pflichtfelder, eigene
Fragen, Einwilligungen, Texte, Sprachen und Erscheinungsbild. Änderungen zuerst
speichern, dann die Vorschau neu laden. Das Banner kennzeichnet den Modus auf
Deutsch und Englisch. Schritte können ohne echte Teilnehmerdaten durchlaufen
werden; erforderliche Angaben werden weiterhin als solche angezeigt.

**Nichts wird gespeichert oder versendet:** Zwischenspeichern, Datei-Upload,
endgültiges Absenden und Zahlung sind deaktiviert. Weiter/Zurück ändert nur den
lokalen Ansichtszustand; Startnummern lösen keine Verfügbarkeitsabfrage aus.

Die Route `/app/events/<slug>/settings/form/preview` erfordert eine
Admin-Sitzung. Der ausschließlich lesende API-Endpunkt
`GET /admin/events/by-slug/<slug>/registration-preview` prüft wie die
Formulareinstellungen `event:read`. Veranstaltung und Bilder werden stets im
Organisation-Kontext der Sitzung gelesen; Antworten sind `private, no-store`.
Es werden keine Teilnehmerdaten bereitgestellt. Öffentliche Formular-Routen
bleiben unverändert auf veröffentlichte Veranstaltungen beschränkt.
