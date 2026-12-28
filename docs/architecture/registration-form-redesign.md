# Öffentliches Nennformular – Teile 1 und 2 (#365)

Umsetzung der abgenommenen Entwürfe vom 21.12.2026: wiederverwendbare Felder, konfigurationsabhängige Schritte, Fehler am Feld und vollständige Länderauswahl. Vereinsbranding, Rechtstextversionen, Mehrfachstarts, Beifahrer, Uploads, Zwischenspeichern und bestehende Zahlungswege bleiben erhalten. Keine Änderung der Serververträge.

Nicht enthalten: Admin-Seite Formular, neue Vor-Ort-Zahlungsoption und Teilnehmerbereich.

## Wiederverwendung und Validierung

`shared/registration-fields` stellt Field, SelectField, Checkbox, CountryField und den Locale-Provider bereit. Fehler werden nach Blur oder expliziter Formularvalidierung sichtbar; Korrekturen entfernen den Feldfehler sofort. Die Livevalidierung läuft in Reacts Ereignisverarbeitung, damit native Listener kontrollierte Eingabewerte nicht vor Reacts onChange zurücksetzen. Fehler- und Hilfetext-IDs sind stabil verknüpft.

Landwerte bleiben ISO-3166-Alpha-2-Codes. 249 Codes werden mittels Intl.DisplayNames lokalisiert, DE/AT/CH vorangestellt und die übrigen Namen lokalisiert sortiert.

Die mobile Navigation erhält eine Freizone am Containerende einschließlich Safe-Area-Inset. Scroll-Padding und Feld-Scroll-Margins halten auch Fehlermeldungen oberhalb der Leiste; direkter Fehlerfokus öffnet eingeklappte Abschnitte und scrollt den gesamten Feldblock. Einen Fehlerkasten mit Sprunglinks gibt es seit Teil 2 nicht mehr. Das Geburtsdatum in der Übersicht wird als Kalenderdatum ohne Zeitzonenverschiebung dargestellt (DE: 16.05.1981, EN: 16/05/1981).

Der gezielte Browser-Smoke lädt ein echtes Vereinslogo hoch und konfiguriert eigene Vereinsfarben. Er prüft das geladene Logo und die Kopfzeilenfarbe bei 1440/390 Pixeln und erzeugt zusätzliche Aufnahmen als `formular-branding-*.png`. Bei 390 Pixeln vergleicht er nach fehlgeschlagenem Weitergehen und direktem Feldfokus die Bounding-Boxes von Feld, Fehlermeldung und Navigationsleiste.

Die Schrittfolge entsteht aus tatsächlicher Formular-, Klassen- und Rechtstextkonfiguration. Gesundheit erscheint nur mit passenden sichtbaren Feldern und Health-Rechtstext in der UI-Sprache. Nicht eingewilligte Gesundheitsdaten werden nicht übertragen. Eine teilweise ausgefüllte Notfallkontakt-Paarung blockiert erst den Gesundheitsschritt, nicht den Fahrer bei wiederhergestellten Drafts.

## Historische Verifikation und visuelle Abweichungen des Teil-1-Stands

Gezielte isolierte Registrierungs-Browsertests und Screenshots aller sieben Schritte bei 1440 × 1000 und 390 × 1000 Pixeln ergänzen die vollständige CI. `registration-redesign.spec.ts` erzeugt `packages/app/test-results/form-365/formular-*.png` sowie `-gesamt.png`, inklusive Fahrer-, Notfall- und Consentfehlern. Er prüft echte Einreichung, Länderformat, Custom-Answer false, Pflichtbeifahrer, Fehlerlinks und Livekorrektur. Testveranstaltungen besitzen einen eigenen, pro Lauf eindeutigen Namen außerhalb der Demo-Veranstaltungsnamen, damit die vollständige Suite ihre bestehenden Veranstaltungen weiterhin eindeutig auswählt. Testpersonen sind pro Lauf eindeutig, damit die bestehende Identitätsprüfung nicht berechtigt wiederholte Personen mit wechselnden Mailadressen abweist.

Direkter Bildvergleich mit den freigegebenen `review/design-1220/entwurf/`-Vorlagen bei beiden Breiten. Verbleibende Unterschiede:

- Echte Veranstaltungsdaten, Branding, Rechtstexte und konfigurierte Felder statt Beispielinhalt; ohne Logo bleibt der vorhandene Organisationsfallback. Kein erfundener Anmeldeschluss und keine angebotene Onlinezahlung ohne Anbieterfreigabe.
- Funktionierende DE/EN-Schaltflächen statt Sprachdropdown; vorhandene Projektschrift und stabile Feld-/ARIA-Labels bleiben.
- Übersetzte Schrittlegenden statt fragender Mustertitel. Klassenwahl bleibt im Fahrzeugeditor zur Korrektur verfügbar; Mehrfachstarts behalten den bestehenden Übernehmen-/Bearbeiten-Ablauf.
- Fachlich notwendige Hinweise und Zwischenspeichern bleiben funktional sichtbar; optionale Fahrzeug-Zusatzangaben sind eingeklappt, Pflichtangaben automatisch geöffnet.
- Notfallkontakt und Blutgruppe teilen den Gesundheitsschritt, Fahrerlizenz bleibt bei den persönlichen Angaben.
- Feldfehler und Zusammenfassung erscheinen schon im jeweiligen Schritt, nicht erst auf einer künstlichen abschließenden Fehlerseite.
- Weitere Reviewangaben sind vollständig aufklappbar, vorhandene Rechtstexte und Zahlungsarten werden nicht durch Musteroptionen ersetzt.

Alle sichtbaren Steuerelemente sind mit vorhandener Funktion verbunden. Kein inhaltsloser Demo-Button wird angeboten.

## Teil 2: Abnahme 28.12.2026, Hinweisrichtung D

Die öffentlichen Formularseiten folgen den freigegebenen Entwürfen vom 27.12.: persönliche Schritttitel, großzügige Plex-Typografie, weichere Desktopkarten, ruhige Zusammenfassung rechts und mobil unter den Feldern. Die Schrittleiste zeigt nur Namen und Haken für bereits durchlaufene Schritte, keine Nummern oder Zahlenkreise. Ein dünner Balken zeigt den Fortschritt; mobil wird der aktive Schritt im horizontalen Verlauf zentriert. Die Hauptaktion nennt ihren Zielschritt. Zurück und Zwischenspeichern bleiben funktional; die mobile Leiste reserviert Platz über den Aktionen.

**Hinweisrichtung D ersetzt den Teil-1-Fehlerkasten vollständig:** Beim Weitergehen oder Absenden werden Fehler ausschließlich an ihren Feldern sichtbar (Text und Symbol, aria-invalid/aria-describedby). Der Fokus geht unmittelbar zum ersten Fehler, öffnet notwendige Zusatzabschnitte und zeigt Feld samt Meldung oberhalb der mobilen Aktion. Eine nichtmodale role=status-Einblendung nennt die Anzahl fehlender Angaben und verschwindet nach vier Sekunden, bei vollständiger Korrektur oder beim Schrittwechsel. Wiederholtes Absenden zeigt sie erneut. Auf dem Desktop sitzt sie rechts außerhalb des Formularaktionsbereichs, mobil mittig oberhalb der festen Leiste; ein Bounding-Box-Test verhindert Überlagerungen der Hauptaktion. Unberührte Felder bleiben bis Blur/Validierung neutral. Auch konfigurierte lange Textantworten erhalten diese feldnahe Validierung. Betriebs-/Netzfehler bleiben von Feldfehlern getrennt. „Nennung offen“ ist nur noch eine schlichte Symbolzeile im Veranstaltungskopf.

DE/EN-Texte verwenden die vorhandene Übersetzungsgrundlage; CS/PL folgen #109. Feldmodi, eigene Fragen, bedingte Schritte, Rechtstext-/Gesundheitsregeln, Branding, Zahlungsanbieter und Serververträge bleiben unverändert. Verwaltung, Teilnehmerbereich und Einstellungen werden nicht umgestaltet.

Bewusste Unterschiede zur illustrativen Vorlage: echte Veranstaltungsinhalte und konfigurierte Felder; DE/EN-Knöpfe statt Demo-Sprachmenü; Klassenkorrektur und bestehender Übernehmen-/Bearbeiten-Ablauf für Mehrfachstarts; keine erfundene Zahlung oder Foto-Funktion. Die Gruppenlegenden bleiben fachlich benannt, während sichtbare Titel persönlich formuliert sind. Alle sichtbaren Knöpfe bleiben funktional.

### Visuelle Prüfung Teil 2

Die Original-HTML-Vorlagen vom 27.12. werden bei 1440/390 neu gerendert und als Bilder neben die echte App gelegt. Die gezielten Formular-Smokes prüfen jeden Schritt, unveränderte Branding-/Konfigurationsdaten und echte Einreichung; D-Zustände enthalten leere, fehlerhafte, korrigierte Felder sowie die ablaufende Einblendung. Auf dem Handy werden aktiver Navigationspunkt, Feldfehler und Zusammenfassung gegen die tatsächlichen Begrenzungen geprüft.

Zusätzliche bewusste Abweichungen: Die Eingabekanten sind für AA stärker als im blassen Mockup (3,51:1 zu Weiß, 3,24:1 zum Canvas); Zurück und Zwischenspeichern besitzen echte mindestens 44-px-Ziele. Die mobile Leiste ist deshalb etwas höher. Blutgruppe steht wie im bestehenden Feldablauf vor dem Notfallkontakt, Fahrerlizenz bleibt bei den persönlichen Angaben. Die D-Vorlage zeigt nur zwei Beispiel-Pflichtfelder; die echte App zeigt und fokussiert den vollständigen konfigurierten Fahrer-/Notfall-/Bestätigungsabschnitt. Die echten DE/EN-Aktionen und tatsächlich verfügbaren Zahlungswege ersetzen die illustrativen Optionen. Keine funktionslosen Steuerelemente bleiben sichtbar.
