# Stabile Nennungsinteraktionen (#355)

## Messung vor Änderungen

Playwright/Chromium, echter Demo-Stack, Desktop 1440 × 900 und Touch 390 × 844. Detailantworten künstlich um 600 ms verzögert. PerformanceObserver erfasst sowohl CLS als auch Layout-Shifts im Klickfenster; MutationObserver zählt entfernte Vorschau- und Zeilenknoten. CDP-Performance-Trace wird als Testartefakt angehängt.

| Ablauf | Requests | Vorschau entfernt | CLS | alle Layout-Shifts |
| --- | ---: | ---: | ---: | ---: |
| dieselbe Vorschauzeile | 1 | 1 | 0,015434 | 0,017628 |
| andere Vorschauzeile | 1 | 1 | 0,015413 | 0,017607 |
| Doppelklick andere Zeile | 3 | 2 | 0,018064 | 0,020257 |

Ursache für 1–3: `openEntry` setzt die Auswahl vor jedem Request auf null. Die Shell entfernt damit Vorschau und Split-Spalte und baut sie nach der Antwort wieder auf. Zwei Klicks und dblclick starten jeweils einen Detailrequest. Kein zusätzlicher wechselnder Preview-Key; der Event-Key ist eine bewusste Mandanten-/Veranstaltungsgrenze und wird beibehalten.

Mobile Baseline: echter CDP-Touch-Wisch nach links öffnet bei langsamem horizontalem Verlauf Mehr (1 touchstart, 0 pointercancel, CLS 0). Diesen Verlauf nicht als Gerätefreigabe missverstehen: `touch-action: manipulation` erlaubt auch horizontales Browser-Panning; schnelle/diagonale Gesten und vertikales Scrollen werden zusätzlich geprüft. Es gibt keine eigenen touchmove-Listener; Pointer Events sollen ohne nicht-passive Touch-Listener arbeiten.

Ursache für 5: Suchmodus hat nur einen Fertig-Handler, keinen Outside-/Back-Handler. Zusätzlich versteckt eine :has-Regel die komplette Floating-Leiste während `.is-searching`. Außentipp lässt den Suchmodus bestehen (1 Suchfeld); die Leiste ist nicht sichtbar.

Nachher-Messung, Touch-/WebKit-Grenzen und Verifikation werden im selben Dokument ergänzt.
