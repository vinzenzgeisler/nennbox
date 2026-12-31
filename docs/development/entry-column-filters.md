# Spaltenfilter der Desktop-Nennungsliste

Die Spaltenköpfe öffnen direkt ein Menü. Aktive Werte stehen unter dem
Spaltentitel; „Alle“ oder „Spaltenfilter zurücksetzen“ entfernt sie.

- **Nennung:** Eingangsdatum und Wunschstartnummer auf-/absteigend sortieren.
- **Klasse:** Eine der Veranstaltungsklassen auswählen.
- **Status:** Workflow-Status auswählen; dieselbe Auswahl wie in den Status-Tabs.
  Auf-/absteigende Statussortierung bleibt im Menü erreichbar.
- **Vollständigkeit:** Zahlung, fehlende Pflichtunterlagen und eingegangener oder
  ausstehender Haftverzicht. Die Filter sind kombinierbar. Es gibt keinen
  zusätzlichen clientseitigen „vollständig“-Gesamtfilter und keinen erfundenen
  Sortierschlüssel für Klasse oder Vollständigkeit. Die bestehende Sortierauswahl
  in der Filterleiste (einschließlich E-Mail-Prüfung) bleibt unverändert.

Alle Menüs ändern ausschließlich den bestehenden EntryQuery-Entwurf.
useEntryFilters/useEntrySearch übernehmen weiterhin Anwendung, Seitensprung,
Auswahlbereinigung und URL-Zustand. Klassenfilter und Vollständigkeitsfilter
sind mit Filterleiste und Chips synchron, der Statusfilter mit den Tabs.

DataTableColumnMenu aus packages/ui verwendet das bestehende Menu mit
Textauslöser und auswählbaren Menüeinträgen. Pfeiltasten, Escape, Außenklick und
Fokusrückgabe stammen aus diesem Baustein. Das Menü liegt viewportbezogen, damit
es nicht am scrollbaren Tabellenbereich abgeschnitten wird; Scrollen außerhalb
des Menüs und Größenänderungen schließen es. Der interaktive Katalogeintrag
steht unter /components im Bereich der App-Muster. Neue Texte sind DE/EN
katalogisiert und über check:i18n geprüft.

Strg/Cmd+A wirkt auf der Desktop-Nennungsliste ohne Vorauswahl oder Tabellenfokus.
Es wählt nur die aktuell geladene, nach dem Warnungsfilter sichtbare Seite aus,
keine nicht geladenen Nennungen. Eingabefelder, Textareas, Selects, editierbare
Inhalte und offene Dialoge behalten ihr normales Tastaturverhalten. Mobile,
leere und noch ladende Listen aktivieren den Shortcut nicht.

Gezielte Regressionstests: EntrySelectAll.test.tsx, EntryColumnHeaders.test.tsx
und DataTableColumnMenu.test.tsx.
