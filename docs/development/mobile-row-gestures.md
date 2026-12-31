# Mobile Zeilengesten

`MobileRow` und `MobileEntryRow` verwenden dieselbe Gestensteuerung aus
`packages/ui/src/mobile-list/`. Fachaktionen und Bestätigungsdialoge bleiben
bei den aufrufenden Features; Wischen allein führt nie eine Aktion aus.

- `touch-action: pan-y pinch-zoom` überlässt Scrollen und Zoom dem Browser.
- Nur primärer Touch startet einen Swipe, nicht Maus oder Stift. Die äußeren
  24 CSS-Pixel beider Bildschirmränder bleiben für Browser-Zurück/Vor frei.
- Ab 8 CSS-Pixeln wird die Achse festgelegt. Horizontal muss die Bewegung
  mindestens um den Faktor 1,4 überwiegen; diagonale/vertikale Absicht bleibt
  bis zum Loslassen gesperrt. Bewegung beendet den Long-Press-Timer.
- Die Zeile folgt dem Finger per `requestAnimationFrame` und CSS-Variable,
  ohne laufend ihren Inhalt neu zu rendern. Jenseits der Aktionsbreite wird
  die Bewegung gedämpft. Ab 56 CSS-Pixeln rastet die Aktion ein; kürzere
  Bewegungen federn zurück. Zurückwischen kann eine offene Zeile schließen.
- Vorschauaktionen sind während der Bewegung deaktiviert. Der anschließende
  Kompatibilitätsklick wird kurz unterdrückt, nicht die nächste physische
  Berührung oder Tastaturaktivierung.
- Abbruch und unerwarteter Capture-Verlust setzen Bewegung und Frames zurück.
  Der normale implizite Capture-Verlust nach dem Loslassen schließt nicht.
- Außenkontakt, Scrollen (auch in verschachtelten Bereichen), Fensterwechsel,
  Escape und Auswahlmodus schließen. Das Öffnen einer anderen Zeile schließt
  die vorherige. Das vorhandene Zeilenmenü folgt derselben Bewegung und
  schließt die Wischaktion beim Öffnen, ohne eine leere Lücke zu hinterlassen.
- Übergänge verwenden UI-Tokens und entfallen bei `prefers-reduced-motion`.

Gezielte Regressionstests: `useRowGesture.test.tsx`, `MobileRow.test.tsx`,
`RowSwipeActions.test.tsx` in der UI-Library und
`features/entries/MobileEntryGestures.test.tsx` in der App.

Für die Geräteabnahme beide Wischrichtungen, langsames/diagonales Scrollen,
Rückwärtsgeste am Rand, Pinch-Zoom, Long-Press und das anschließende Antippen
auf iOS Safari/PWA und Android Chrome/PWA prüfen. Synthetische Pointer-Tests
ersetzen keine reale Browser- oder Geräteabnahme.
