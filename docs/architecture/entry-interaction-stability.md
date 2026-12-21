# Stabile Nennungsinteraktionen (#355)

## Messung vor Änderungen

Playwright/Chromium, echter Demo-Stack, Desktop 1440 × 900 und Touch 390 × 844. Detailantworten künstlich um 600 ms verzögert. PerformanceObserver erfasst sowohl CLS als auch Layout-Shifts im Klickfenster; MutationObserver zählt entfernte Vorschau- und Zeilenknoten. CDP-Performance-Trace wird als Testartefakt angehängt.

| Ablauf | Requests | Vorschau entfernt | CLS | alle Layout-Shifts |
| --- | ---: | ---: | ---: | ---: |
| dieselbe Vorschauzeile | 1 | 1 | 0,015434 | 0,017628 |
| andere Vorschauzeile | 1 | 1 | 0,015413 | 0,017607 |
| Doppelklick andere Zeile | 3 | 2 | 0,017956 | 0,020149 |

Ursache für 1–3: `openEntry` setzt die Auswahl vor jedem Request auf null. Die Shell entfernt damit Vorschau und Split-Spalte und baut sie nach der Antwort wieder auf. Zwei Klicks und dblclick starten jeweils einen Detailrequest. Kein zusätzlicher wechselnder Preview-Key; der Event-Key ist eine bewusste Mandanten-/Veranstaltungsgrenze und wird beibehalten.

Mobile Baseline: echter CDP-Touch-Wisch nach links öffnet bei langsamem horizontalem Verlauf Mehr (1 touchstart, 0 pointercancel, CLS 0). Diesen Verlauf nicht als Gerätefreigabe missverstehen: `touch-action: manipulation` erlaubt auch horizontales Browser-Panning; schnelle/diagonale Gesten und vertikales Scrollen werden zusätzlich geprüft. Es gibt keine eigenen touchmove-Listener; Pointer Events sollen ohne nicht-passive Touch-Listener arbeiten.

Ursache für 5: Suchmodus hat nur einen Fertig-Handler, keinen Outside-/Back-Handler. Zusätzlich versteckt eine :has-Regel die komplette Floating-Leiste während `.is-searching`. Außentipp lässt den Suchmodus bestehen (1 Suchfeld); die Leiste ist nicht sichtbar.

Die übernommene Baseline (`.openclaw/baseline.log`) zählt Requests kumulativ als 1 / 2 / 5; die Tabelle zeigt die Differenzen pro Interaktion (1 / 1 / 3), keine geänderten Erwartungen. Unterschiedliche Baseline-Läufe variieren beim Detail-Shift geringfügig.

## Messung nach Änderungen

Gleicher Demo-Stack, Viewports und 600-ms-Netzwerkverzögerung; Messlauf vom 21.12.2026 nach dem einmaligen main-Merge. Die Messfenster erfassen ausdrücklich auch Shifts nach Benutzereingaben, nicht nur den oft beschönigenden CLS.

| Ablauf | Requests | Vorschau entfernt | CLS | alle Layout-Shifts |
| --- | ---: | ---: | ---: | ---: |
| dieselbe Vorschauzeile | 0 | 0 | 0 | 0 |
| andere Vorschauzeile | 1 | 0 | 0,000065 | 0,000065 |
| Doppelklick andere Zeile | 1 | 1 | 0,000022 | 0,000022 |

Beim Wechsel ins Detail wird die Vorschau einmal absichtlich entfernt; vorher verschwinden keine Zeilen. Beim Auswahlwechsel bleiben Vorschau-DOM und Zeilenposition bestehen. Advisory-Warnungen werden nicht wegen einer Vorschauauswahl nachgeladen. Die unabhängige Änderungsanfragen-Abfrage steht unter den bereits bedienbaren Fahrer-/Fahrzeugfeldern und verschiebt diese nicht mehr nachträglich. Keine zusätzlichen Produktions-Timeouts, um Ladeprobleme zu verdecken.

Die ausgewerteten Chromium-Traces erfassen im Detailwechsel noch Long Tasks von 104–138 ms, beim Auswahlwechsel 0–51 ms und bei gleicher Zeile keinen. Das ist keine Behauptung vollständiger Jank-Freiheit; eine vergleichbare Long-Task-Baseline fehlt. CDP-Trace und strukturierte Interaktionsmetriken werden als Playwright-Testartefakte erzeugt.

Der CI-Browserlauf entdeckte zusätzlich einen verlorenen Batchwert beim Desktop-/Handywechsel: Der ausgewählte Detailrecord ersetzte den Listenrecord ohne dessen pendingChangeSummary. mergeEntryListSelection erhält nun diese kanonische Listenzusammenfassung, übernimmt aber aktuelle Detailfelder. Auch leere oder entfernte Zusammenfassungen aus einem Refresh gewinnen vor alten Vorschauwerten. Drei neue Regressionstests; der vorhandene participant-rest-Browsertest bleibt unverändert und besteht nach der Produktkorrektur 10/10 Wiederholungen (1,3 min).

## Touch und Suchnavigation

390 × 844, mobile Chromium-Kontext, echte CDP-Touch-Sequenzen: langsamer horizontaler Wisch und schneller leicht diagonaler Wisch jeweils 1 touchstart, 0 pointercancel, CLS 0; vertikaler Wisch scrollt tatsächlich und erzeugt erwartungsgemäß 1 pointercancel, ohne Detail oder Aktion zu öffnen. Die absichtliche Aktionsfreigabe verändert die Zeilenaufteilung innerhalb des Eingabefensters (Shift 0,000793), nicht den CLS. Ein unmittelbar folgender neuer Aktionstipp öffnet das Sheet. Wiederholungen zeigten zuvor Touch-Pointerdown/-up ohne browserseitigen click, bereits vor React. Auch sequenziell injizierte Touch-Ereignisse widerlegten einen reinen Playwright-Parallelitätsfehler. Die Aktion verarbeitet deshalb gültige primäre Touch-Pointer-Releases direkt. Bewegung über 10 px, Release außerhalb, Cancel, Capture-Verlust und zweiter Finger verhindern die Aktivierung. Ein globaler Guard konsumiert höchstens den folgenden physischen Kompatibilitäts-Click (auch nach Layoutwechsel), wird beim nächsten echten Pointerdown entfernt und lässt Keyboard-/Assistive-Clicks unverändert durch; kein neuer Timer.

`pan-y pinch-zoom` überlässt Scrollen/Zoomen dem Browser. Pointer-Capture hält den Kontakt auch außerhalb der Zeile; Capture-Verlust, zweite Finger und Abbruch verwerfen die Geste. Menü und Tastatur bleiben gleichwertige Alternativen, Escape schließt die freigegebene Aktion.

Suchabschluss verwendet echten History-Abschluss statt geschätzter Wartezeit. Der URL-Schreiber merkt sich den zuletzt angewendeten Filter, damit ein Browser-Zurück nicht die URL vor dem Debounce wiederherstellt. Hooktests prüfen diese Parent-/Child-Effect-Reihenfolge und einen bereits vorher registrierten popstate-Listener separat. Der Suchmodus beansprucht seine History-Traversierung bereits vor der Listener-Ausführung; dadurch kann ein früherer Filter-Listener nicht während eines React-Flush die Such-URL zurücksetzen.

## Verifikation und Grenzen

Finaler Nachweis vom 21.12.2026: unveränderte native Touch-Spec 10/10 bestanden (1,3 min), danach alle drei #355-Browsertests bestanden (23,3 s). Nach dem Batch-Merge-Fix erneut alle drei #355-Browsertests bestanden (28,0 s). Finale Metriken entsprechen der Tabelle; Detail-Long-Task 123 ms. Aktuellster Nachweis unter .openclaw/merged-final-proof, Screenshots direkt als Bilder geprüft. Der erste Zehnerlauf hatte 9/10 bestanden: der einzige Ausfall lag vor jeder Geste beim Eventload; Trace belegt net::ERR_NETWORK_CHANGED für /admin/events, /admin/organization und /runtime/bootstrap. Keine Assertions, Eingaben oder Timeoutbudgets dafür geändert. Finale Artefakte lokal unter .openclaw/final-touch-proof-clean und .openclaw/final-proof.

Bestehende Testerwartungen wurden nicht abgeschwächt. Der neue Such-Hook-Testharness meldet einen simulierten URL-Write nun explizit wie der Produktions-Filterwriter; die vorhandenen Paul-/URL-/Back-Erwartungen bleiben unverändert. Neue Tests prüfen zusätzliche No-op-, Request-Race-, Warnungs-, Pointer- und Suchnavigationseigenschaften. Messpausen und künstliche Netzlatenz existieren nur im E2E-Test. Acht zusätzliche Action-Tests prüfen Touch ohne click, Kompatibilitäts-Doppelaktivierung, frischen Folgetipp, Keyboard, Bewegung/Outside, Cancel/Capture-Verlust, zweiten Finger und Maus. Die native E2E-Eingabe und ihre Erwartungen bleiben unverändert. Der separate CI-Fehler im Zwei-Organisationen-Test war eine ungeordnete SQL-Mailliste: snapshotOfA sortiert nun nach emailOutbox.id; alle Daten und Mandantenschutz-Assertions bleiben erhalten (7/7 gezielt bestanden).

Die Screenshots bei 1440 und 390 px werden direkt als Bilder verglichen; dies ist eine Stabilitätskorrektur, keine Neugestaltung. Playwright-WebKit ist ein Engine-Test, keine Freigabe auf einem echten iPhone. Auch mobiler Chromium/CDP ersetzt kein physisches Android-Gerät. Der gezielte Playwright-WebKit-Versuch ist bereits an der HTTP-Smoke-Anmeldung blockiert: Trace zeigt `/auth/identity` ohne Cookie-Header mit Status 401, bevor irgendeine #355-Interaktion ausgeführt wird. Dafür wird weder die Sitzungsabsicherung gelockert noch ein bestandener WebKit-Lauf behauptet.

Die Geräteabfrage am 21.12.2026 liefert nur zwei nicht verbundene iOS-Nodes, keinen verbundenen Android-Node. Diese Geräteprüfung bleibt als ausdrücklich benannte Grenze bestehen.

Direkter Vorher-/Nachher-Bildvergleich: Desktop und normale Handyliste behalten ihre Geometrie; im Suchmodus bleibt nun die Floating-Leiste sichtbar. Keine neu eingeführten funktionslosen Controls. Die kurz sichtbare native Tipp-Hervorhebung im Such-Screenshot ist kein neues Layout-Element.
