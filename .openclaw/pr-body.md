## Stabile Nennungsinteraktionen

Closes #355

### Stand (Draft)
- Übernommene Messung: Auswahl löscht die Vorschau vor jeder Antwort; Doppelklick startet bis zu drei Requests.
- Vorschau bleibt beim Nachladen bestehen, identische Auswahl ist ein No-op und laufende Detailreads werden geteilt.
- Warnungen bleiben bei derselben Veranstaltung während einer Aktualisierung sichtbar.
- Inline-Suche lässt die Handy-Leiste sichtbar und schließt bei Außentipp bzw. Zurück.

### Noch in Prüfung
- Robustheit der Pointer-Gesten, Scroll-Konflikte und Suchabschluss beim Wischen.
- Verbleibende Layout-Shifts im Detail, gezielte E2E, Performance-Trace und Bilder bei 1440/390 px.
- CHANGELOG und endgültiger Vorher/Nachher-Nachweis.

Keine Timeouts zur Verdeckung von Ladefehlern; keine abgeschwächten Testerwartungen.
