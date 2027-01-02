# Ablaufvarianten – Qualitätsgate #498

Stand: 02.01.2027, Draft-PR [#504](https://github.com/vinzenzgeisler/nennbox/pull/504).
**288 relevante Varianten, 16 Invariantengruppen; keine vollständige 1.0-Freigabe:**
Die allgemeine Sackgassen-Entscheidung G2 bleibt offen.

## Matrix und Ergebnis je Variante

Vollständiges kartesisches Produkt aus 16 Workflow-Formen und jeweils
Online/Überweisung/bar × Zahlung vor/nach Zulassung × Haftverzicht
on_site/advance/off: **16 × 3 × 2 × 3 = 288 Varianten**.
Jeder Testname ist eindeutig, z. B. `S15-cash-after-off`. Pro Tabellenzeile
werden alle 18 Kombinationen separat gegen PostgreSQL ausgeführt.

| Form | Warteliste | Ablehnung | Vorauswahl | eigener Zusatzstatus | Ergebnis |
| --- | --- | --- | --- | --- | --- |
| S00 | nein | nein | nein | nein | 18/18 erfolgreich |
| S01 | ja | nein | nein | nein | 18/18 erfolgreich |
| S02 | nein | ja | nein | nein | 18/18 erfolgreich |
| S03 | ja | ja | nein | nein | 18/18 erfolgreich |
| S04 | nein | nein | ja | nein | 18/18 erfolgreich |
| S05 | ja | nein | ja | nein | 18/18 erfolgreich |
| S06 | nein | ja | ja | nein | 18/18 erfolgreich |
| S07 | ja | ja | ja | nein | 18/18 erfolgreich |
| S08 | nein | nein | nein | ja | 18/18 erfolgreich |
| S09 | ja | nein | nein | ja | 18/18 erfolgreich |
| S10 | nein | ja | nein | ja | 18/18 erfolgreich |
| S11 | ja | ja | nein | ja | 18/18 erfolgreich |
| S12 | nein | nein | ja | ja | 18/18 erfolgreich |
| S13 | ja | nein | ja | ja | 18/18 erfolgreich |
| S14 | nein | ja | ja | ja | 18/18 erfolgreich |
| S15 | ja | ja | ja | ja | 18/18 erfolgreich |

Bar-Varianten erlauben ausschließlich Vor-Ort-Zahlung. Vorauswahl ist ein
zusätzlicher offener Workflow-Schritt, kein separater Produkt-Schalter. Eigene
Zusatzstatus teilen Zulassungskategorie und Bedeutung `done` mit dem Grundstatus.
Zahlungszeitpunkt und Rechnungsausgangspunkt (`registration`/`admission`) werden
variiert; das ist keine konfigurierbare Zahlungssperre. Haftverzicht wird sowohl
vor als auch am Veranstaltungstag geprüft (Berliner Datum).

## Durchgespielter Lebenszyklus

Öffentliche Nennung samt identischer Wiederholung → gegebenenfalls Vorauswahl →
Zulassung mit Zahlung davor/danach → volle Klasse mit zwei FIFO-Wartenden oder
atomarer Ablehnung weiterer Nennung ohne Warteliste → bezahlter Rückzug bzw.
bezahlte Ablehnung → vollständige Erstattung samt Wiederholung → Nachrücken und
erneuter Abgang → vier bestätigte Ablaufänderungen bei vorhandenen Nennungen →
Weiterarbeit mit tatsächlichen Übergängen, erneuter Zahlung, Rückzug, Erstattung
und neuer öffentlicher Nennung mit Wiederverwendung einer freigegebenen Nummer.

Die Ablaufänderungen sind: Status hinzufügen und nutzen, Schlüssel/Labels bei
stabiler ID umbenennen, Darstellungsbedeutung ändern, genutzten Status mit
expliziter kategorietreuer Migrationszuordnung entfernen. Unbestätigte Änderung,
Entfernung ohne Zuordnung und Kategorienwechsel einer belegten Bedeutung werden
zurückgewiesen; danach bleiben Plätze, Belege und Nennungen unverändert bedienbar.
Vorauswahl gilt auch für nachrückende Nennungen.

## 16 Invariantengruppen

1. Wiederholte Nennung erzeugt genau eine Nennung und Rechnung je Gruppe.
2. Gespeicherte Kategorie stimmt mit dem Resolver der gepinnten Revision überein.
3. SQL und `holdsClassSeat` stimmen überein; belegte/freie Plätze entsprechen dem
   unabhängigen Szenario-Zwischenstand und überschreiten nie die Klassenkapazität.
4. Nummern-Claims entsprechen exakt allen platzhaltenden Nennungen; keine Doppelbelegung.
5. Einmal zugeteilte Nummern bleiben über Übergänge und Revisionen gespeichert.
6. FIFO-Positionen und Angebote stimmen; Nachrücken reserviert genau einen Platz.
7. Jeder Zahlungsbeleg hat Rechnung, Gruppe und Nennung; fehlende Rechnung wird nicht bebucht.
8. Provider-Wiederholungen (auch parallel), Bankimport/-bestätigung und Kassenwiederholung
   erzeugen keine zweite Buchung.
9. Soll entspricht dem ursprünglichen Tarif (4.200 Cent), bei wartender Nennung 0;
   spätere Konfigurationsänderungen erfinden keine Gebühr.
10. Bruttoeingang, Erstattung und Netto entsprechen unabhängig gesetzten Cent-Erwartungen.
11. Erstattungen sind mit Zahlung/Provider-Beleg verknüpft und überschreiten keinen Eingang.
12. Rechnungsstatus entspricht Soll und Netto im Ledger.
13. Jede Nennung hat einen auflösbaren Pin und einen gültigen Weg heraus; tatsächliche
    Übergänge prüfen zusätzlich die erlaubten Kanten statt nur den Graphen zu lesen.
14. Bestätigte Migrationen speichern genau den Entwurf, pinnen und journalisieren jede
    Nennung einmal; keine implizite Zulassung/Erstattung oder Änderung von Platz/Beleg.
15. Haftverzicht-Modus projiziert vor/am Veranstaltungstag korrekt; `off` erzeugt
    keine erforderliche Dokumentzeile.
16. Nach Migration funktionieren Übergänge, Zahlung, Erstattung und neue Nennungen
    einschließlich Freigabe und erneuter Reservierung derselben Startnummer.

## Ausführung und Nachweisgrenze

Abschlusslauf `2fe2148`: **288/288 DB-Varianten erfolgreich**, insgesamt
**584 erfolgreich + 1 ausdrücklich erwarteter Soll-Fehler** in drei neuen Dateien;
Vitest-Laufzeit 483,06 Sekunden. Bezahlte Ablehnung und Vorauswahl beim Nachrücken
sind eingeschlossen. Typprüfung, Migrationen und unveränderter Pre-push-Hook sind
grün; `check:max-lines` ist grün (alle neuen Dateien höchstens 220 Zeilen).
Ein pg-DeprecationWarning bei parallelen Ereignissen ist kein fehlgeschlagener
Test; externe Provider-Verbindungen wurden nicht verwendet.

Der vorhandene Host-Helfer erzeugt den temporären PostgreSQL-16-Container,
führt Typprüfung und Migrationen aus und räumt ihn auf. Nur sein abschließender
Testaufruf wird per exportierter Shellfunktion auf die neuen Dateien begrenzt;
der Helfer selbst bleibt unverändert:

```bash
export NODE_OPTIONS=--max-old-space-size=1536
npm() {
  if [[ "$1" == test ]]; then
    command npm test -- --run --no-file-parallelism \
      packages/adapter-postgres/src/workflow-variants.integration.test.ts \
      packages/adapter-postgres/src/workflow-variants-config.test.ts \
      packages/core/src/workflow-optional-categories.test.ts --reporter=dot
  else
    command npm "$@"
  fi
}
export -f npm
set -o pipefail
bash ~/Developer/msc/tools/integration-test.sh 2>&1 | tail -40
```

Wiederverwendet werden `seedPaths`/`workbasketSeed` und `creditLine` aus den
bestehenden Integrations-Fixtures. Übergänge laufen über `transitionEntry` und
gepinnten Workflow; Online-Zahlung/Erstattung über echte Adapter-Ereignisse,
Überweisung über Import/Bestätigung, Barzahlung über die Kasse. Keine externen
Provider-, Browser- oder Netzwerk-End-to-End-Tests. Diese endliche Matrix beweist
nicht jede frei konstruierbare Graphform oder jedes mögliche Parallelitätsinterleaving.

## Gefundene Lücken → Fundstelle → Fix-Vorschlag → Test

- **G1, behoben in diesem PR:** Optionale Wartelisten-/Ablehnungskategorien wurden
  trotzdem verlangt → `packages/core/src/status-projection.ts:243` → nur
  pending/accepted/withdrawn verpflichtend, alle vorhandenen Status weiter erreichbar →
  drei neue Tests reproduzierten den Fehler vor der Korrektur; sieben normale Core-
  Regressionen und die Matrix prüfen die Korrektur (bestehende Erwartungen unverändert).
- **G2, offen / 1.0-Entscheidung nötig:** Kein Unterschied zwischen bewusst terminalen
  und versehentlich endenden Status → `packages/core/src/status-projection.ts:252`,
  `packages/core/src/workflow-model.ts:35` → explizite Endstatus-Semantik und
  Kompatibilität historischer Revisionen festlegen; anschließend Nicht-Endstatus ohne
  ausgehende Kante zurückweisen → `workflow-optional-categories.test.ts` enthält einen
  klar markierten `it.fails`-Soll-Test mit einem unbeabsichtigt endenden Zulassungsstatus.
  Nach der Entscheidung als normalen Test aktivieren und um bewussten Endstatus ergänzen.

G2 ist kein versteckter grüner Nachweis: Der Soll-Test dokumentiert ausdrücklich
fehlendes Produktverhalten, während alle Status der getesteten Matrix einen
Ausgang besitzen. #498 wird nicht geschlossen. Der Haftverzicht-Modus ist gemäß
Architektur eine unabhängige Projektion, keine bisher vorhandene Workflow-Sperre.
