# Startnummer und Startgeld direkt bearbeiten

Im Eigenschaften-Block der Nennung öffnet ein Klick auf Startnummer bzw.
Startgeld das Eingabefeld direkt anstelle des Werts. Enter speichert, Escape
verwirft. Speichern und Abbrechen sind auch als Icon-Buttons erreichbar.
Das Zeilenmenü „Startnummer ändern“ aktiviert dasselbe fokussierte Feld und
scrollt es in den sichtbaren Bereich. Auf dem Handy gilt derselbe Ablauf.

- Startnummer: Der bestehende PUT-Endpunkt prüft Belegung und Nummernbereich.
  Fehler bleiben am Feld; ein leerer Wert entfernt nur die bestätigte Nummer.
  Ein vorhandener Nummernwunsch bleibt erhalten und wird als Hinweis gezeigt.
- Startgeld: Nur nichtnegative Beträge sind erlaubt. Sobald der Betrag abweicht,
  erscheint ein Pflichtfeld für den Grund. Bisheriger Betrag, neuer Betrag und
  Differenz werden angezeigt. Die bestehende Aktion `adjust_amount` verwendet die
  aktuelle Revision und schreibt den Verlauf mit Actor, Zeitpunkt und Grund.
- Bei bereits bezahlten Nennungen muss die Differenz unter Zahlungen manuell
  geklärt werden. Diese Oberfläche bucht, belastet und erstattet nichts selbst.
- Bearbeitbarkeit richtet sich ausschließlich nach den serverseitigen
  `availableActions`: `start_number` bzw. `adjust_amount`.

Die Oberfläche verwendet `AppInlineEdit` aus `packages/ui`, ohne
Feature-CSS. DE/EN-Texte stehen im registrierten Katalog `entry-inline`.
Der alte separate Startnummer-Abschnitt entfällt vollständig.

Tests: UI-Interaktionen in `AppInlineEdit.test.tsx`, Feldvalidierung und
bestehende autoritative Nachladung in `EntryPropertyEditors.test.tsx` sowie der
isolierte Browser-Spec `entry-inline-edit.spec.ts` (eigene Veranstaltung;
kein Teilnehmer-Login und keine Mutation geteilter Demo-Nennungen).
