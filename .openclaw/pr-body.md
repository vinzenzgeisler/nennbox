## Stabile Nennungsinteraktionen

Closes #355

### Ursachen und Änderungen
- Der Detailread hat die bestehende Auswahl zuerst gelöscht: Vorschau und Split wurden entfernt und neu aufgebaut. Auswahl bleibt jetzt sichtbar; identische Auswahl ist ein No-op, click/click/dblclick teilen einen laufenden Read. Fehler und überholte Antworten lassen die aktuelle Vorschau stehen.
- Vorschaudaten haben die Warnungsabfrage der gesamten Liste invalidiert. Advisory-Warnungen bleiben beim Refresh im selben Veranstaltungsscope sichtbar; die unabhängige Änderungsanfragen-Abfrage steht unter den bereits nutzbaren Fahrer-/Fahrzeugfeldern.
- Touch verwendet `pan-y pinch-zoom` und Pointer-Capture statt Abbruch beim Verlassen der Zeile. Vertikales Scrollen, Capture-Verlust und zweite Finger brechen sicher ab; der nächste echte Tipp funktioniert sofort. Menü-/Tastaturalternativen bleiben erhalten. Nachgewiesene Touch-Releases ohne nativen click werden direkt per Pointer-Up verarbeitet, inklusive Bewegung-/Outside-/Cancel-Prüfung. Der folgende Kompatibilitäts-Click wird ohne Timer abgefangen; der nächste echte Pointerdown sowie Keyboard-/Assistive-Aktivierungen bleiben sofort nutzbar.
- Inline-Suche lässt die Handy-Leiste sichtbar und schließt bei Außentipp, Escape, Zurück oder Leistenaktion, ohne deren ersten Tipp zu konsumieren. Die Liste mountet ihre Bedienelemente schon während des Metadatenladens.
- Such-History wartet auf tatsächliches popstate statt Timeout. Der URL-Schreiber merkt die angewendete Suche; eine aktive Such-Traversierung wird schon vor der Listener-Ausführung erkannt. Das behebt das reale Parent-/Child-Effect- und Listener-Rennen beim Browser-Zurück.

- Die erste finale CI deckte einen weiteren echten Vorschaufehler auf: Beim Wechsel von Desktop zu Handy ersetzte der ausgewählte Detailrecord den Listenrecord und löschte dessen nur im Batch gelieferte `pendingChangeSummary`. Der Merge behält nun die kanonische Listenzusammenfassung, einschließlich leerer/entfernter Zusammenfassungen nach Refresh. Drei neue Unit-Tests; `participant-rest.spec.ts` und sämtliche bestehenden Erwartungen unverändert. Kein Fixture-Workaround. Der betroffene unveränderte Warteschlangen-Test ist anschließend **10/10 grün (1,3 min)**, ebenso die drei neuen Merge-Unit-Tests, gezieltes Lint und App-Typprüfung.

### Messung vor / nach
Demo-Stack, Chromium, 1440 × 900 und Touch 390 × 844; Detailantworten um 600 ms verzögert. Observer messen auch Shifts nach Eingaben und entfernte DOM-Knoten; CDP-Performance-Trace und strukturierte Metriken sind Playwright-Artefakte.

| Ablauf | Requests vorher → nachher | Vorschau entfernt | CLS vorher → nachher | alle Shifts vorher → nachher |
| --- | --- | --- | --- | --- |
| gleiche Zeile | 1 → 0 | 1 → 0 | 0,015434 → 0 | 0,017628 → 0 |
| andere Zeile | 1 → 1 | 1 → 0 | 0,015413 → 0,000065 | 0,017607 → 0,000065 |
| Doppelklick | 3 → 1 | 2 → 1 (Detailwechsel) | 0,017956 → 0,000022 | 0,020149 → 0,000022 |

Echte CDP-Touch-Sequenzen: langsamer/schneller horizontaler Wisch jeweils 0 pointercancel, CLS 0; vertikaler Wisch scrollt tatsächlich und erzeugt erwartungsgemäß 1 pointercancel, ohne Aktion/Detail. Direkter Bildvergleich vor/nach bei 1440/390 px: gleiche Listengeometrie, Suchleiste jetzt mit sichtbarer Navigation. Keine neu eingeführten funktionslosen Controls. Keine zusätzlichen Produktions-Timeouts zum Verstecken von Ladefehlern.

### Tests und Erwartungen
- Gezielte Unit-Tests für Request-Races, Warnungs-Scopes, Pointer-Gesten, Suchabschluss und URL-/Listener-Reihenfolge.
- Beim ersten Zehnerlauf bestanden 9/10; ein Setup-Ausfall trat vor jeder Geste auf: Browsertrace belegt `net::ERR_NETWORK_CHANGED` für `/admin/events`, `/admin/organization` und `/runtime/bootstrap`. Keine Assertion/Timeout/Inputänderung als Reaktion darauf.
- Finaler unveränderter Nachweis: native Touch-Spec **10/10 grün (1,3 min)**, anschließend vollständige #355-Spec **3/3 grün (23,3 s)**. Nach dem Batch-Merge-Fix erneut vollständige #355-Spec **3/3 grün (28,0 s)**; finale Metriken wie Tabelle, Detail-Long-Task 123 ms; direkte finale Bildprüfung 1440/390 px abgeschlossen.
- Gefilterte isolierte Browserläufe nur für `entry-jank.spec.ts`; Desktop/Toucheingabe und Suchnavigation separat nach jeweiliger Korrektur geprüft. WebKit separat versucht, aber bereits vor dem Einstieg blockiert: am HTTP-Localhost-Smoke-Origin wird kein Sitzungs-Cookie gesendet, `/auth/identity` liefert 401. Kein bestandener WebKit-Interaktionstest behauptet.
- Acht neue Action-Unit-Tests decken fehlenden nativen click, Doppelaktivierung, frischen Folgetipp, Keyboard, Bewegung/Outside, Cancel/Capture-Verlust, zweiten Finger und Maus ab; zusammen mit den vorhandenen Row-/Gesture-Tests 28/28 grün. Die ursprüngliche native Browser-Eingabe und alle E2E-Erwartungen bleiben unverändert; alternative Fixture-/CSS-Versuche wurden verworfen.
- Separater CI-Fixture-Fix: `snapshotOfA()` sortiert die SQL-Mailliste nach `emailOutbox.id`. Der erste CI-Fehler enthielt ausschließlich vertauschte Mailzeilen; keine Daten oder Schutz-Assertions entfernt/geändert. Betroffener Mandantenschutz lokal 7/7 grün.
- Build, Pre-push-Gates und CI siehe Checks; keine Hooks umgangen. `origin/main` einmal gemergt. CHANGELOG aktualisiert.
- **Keine Testerwartungen abgeschwächt.** Neue Regressionen hinzugefügt. Der Such-Hook-Harness meldet simulierte URL-Writes wie der reale Filterwriter; bestehende Paul-/URL-/Back-Erwartungen unverändert. Die geerbte Baseline zählte Requests kumulativ 1/2/5; die Tabelle normalisiert dies zu 1/1/3 pro Interaktion. Der lokale Lintblocker war eine ignorierte überlange Repro-Datei; als Textartefakt gesichert, keine Lintregel gelockert.

### Grenzen
Ausgewertete Traces zeigen Detail-Long-Tasks von 104–138 ms, Auswahlwechsel 0–51 ms, gleiche Zeile keinen; keine Behauptung vollständiger Jank-Freiheit, keine vergleichbare Long-Task-Baseline. Playwright-WebKit ist keine echte iPhone-Freigabe, CDP kein physisches Android-Gerät. Geräteabfrage: nur getrennte iOS-Nodes, keine verbundenen Mobilgeräte. Physischer iOS-/Android-Check bleibt offen. Details: `docs/architecture/entry-interaction-stability.md`.
