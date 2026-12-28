# CSS-Ratchet: nur sinken (#134)


eigene App-Oberflächen verwenden die Design-Library; App-CSS bleibt Seitenlayout.

ein `npm run check:css-ratchet` vergleicht die Summen mit
`scripts/css-ratchet.baseline.json` und zeigt Änderungen je Datei. Jede steigende
Metrik schlägt fehl, auch wenn eine andere sinkt. Sinkende Werte geben nur einen
Hinweis aus: Parallele Refactorings (z. B. #393) dürfen nicht unnötig blockieren.
Nach einem Abbau die Baseline im selben PR senken:

`npm run check:css-ratchet -- --update`

Das Update verweigert Erhöhungen. Auch manuell erhöhte Baseline-Summen werden gegen
`origin/main` abgewiesen. Vor dem Vergleich `git fetch origin main` ausführen;
die CI lädt die Historie. Die initiale Baseline wurde auf main `0f9817c` erzeugt,
ohne Änderungen an App-Dateien. Die erste Einführung hat noch keine Baseline auf main.

## Zählregeln

- Rekursiv alle `packages/app/src/**/*.css`; physische Zeilen einschließlich
  Leerzeilen und Kommentaren, kein Phantom-Eintrag nach abschließendem Zeilenumbruch.
- Hex-Literale mit 3/4/6/8 Stellen; Kommentare und Strings zählen nicht.
- `rgb/rgba/hsl/hsla()` (ohne Beachtung der Großschreibung), außer in Kommentaren,
  Strings oder `var(...)` einschließlich verschachtelter Fallbacks.
- Numerische `px`-Werte außerhalb von Custom-Property-Definitionen (`--name: …`).
  Null und Beträge von genau 1px sind als Hairlines ausgenommen, auch -1px.
  Andere px-Fallbacks in `var()` zählen. Kommentare und Strings zählen nicht.
- Eindeutige App-Dateipfade je Gate: ESLint aus `max-lines-exceptions.json` und
  `native-control-exceptions.json`, Stylelint aus `stylelint-exceptions.json`.
  Andere Pakete und allgemeine Datei-Globs sind keine App-Ausnahmen.

Die genaue Messung ergibt **5119 Zeilen, 29 Hex, 6 Farbfunktionen, 214 px,
0 ESLint- und 0 Stylelint-Ausnahmen**. Die grobe Issue-Messung (30 Hex/315 px)
enthielt anders als diese Regeln auch Kommentare bzw. Hairlines/Token-Definitionen.
Die Datei-Snapshots erklären jede Änderung; die Grenze gilt für Gesamtsummen,
nicht für einzelne Dateien, damit Aufteilungen und Verschiebungen möglich bleiben.

Das Gate läuft am Ende von `npm run lint`, damit sowohl der bestehende lokale
Pre-push-Hook als auch der CI-Lint-Job es ausführen. Der lokal installierte,
nicht versionierte Hook selbst bleibt unverändert. Keine zusätzlichen Dependencies.
