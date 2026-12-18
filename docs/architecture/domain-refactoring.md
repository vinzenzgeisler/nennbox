# R1, erster Schnitt: Kontoauszug / Bankabgleich

Part of #293. Keine Abschlussreferenz: R1 bleibt offen.

## Inventar und Zielstruktur

Der Bankabgleich hat einen klaren, kleinen Implementierungsrand: drei Postgres-
Module, eine Fixture und neun bestehende Integrationssuiten; im Core neun reine
Parser-, Hash-, Matching- und Portmodule plus fünf bestehende Tests. Alle neuen
Implementierungsdateien bleiben unter dem 300-Zeilen-Gate. SQL, Schema, Migrationen,
API-Routen und Produkt-Composition bleiben unverändert.

- `packages/core/src/payments/bank/`: bisherige `bank-*.ts`, inklusive Tests.
- `packages/adapter-postgres/src/payments/bank/`: bisherige `bank-reconciliation*.ts`, inklusive Tests/Fixture.
- Bestehende flache Implementierungspfade bleiben als gezielte Re-Exports erhalten;
  alle internen Consumer werden auf die neuen Pfade umgestellt. Keine neuen Barrels.
- Kleine Querschnittsbündelung erst nach Inventar: bestehender Archiv-Guard und
  System-Bypass nach `adapter-postgres/src/guards/`; Mandanten-Transaktionshilfe
  nur bei risikofreier Extraktion. Keine Änderung von Guard-/Sperrreihenfolge und
  keine Writer-Umstellung aus #281. Actor-Varianten werden nicht semantisch vereinheitlicht.

## Reihenfolge / weitere kleine PRs

- [x] PR #345: Kontoauszug / Bankabgleich + kleine bestehende Guard-Hilfen.
- [x] Zweiter Schnitt: Kasse / Zahlungsbereich, Zahlungsprovider / Rechnungen / Erstattungen (Part of #293).
- [x] Teilnehmer-Zugang und Teilnehmergedächtnis.
- [ ] Registrierung / Nennungen / Status / Warteliste.
- [ ] Tickets / Mail / Dokumente.
- [ ] Lebenszyklus / Organisation / Auth.
- [ ] Module und Zeitnahme innerhalb bestehender Composition (ADR 0004/0005).
- [ ] Core → contracts: bekannte Abweichung zur ADR-0002-Tabelle explizit
      entscheiden; dieser mechanische Schnitt legitimiert sie nicht.

## Nachweis der Verhaltensgleichheit

1. `npm ci`; unveränderte Unit- und komplette Postgres-Integrations-Baseline vor
   dem Verschieben, inklusive Testanzahl.
2. Mechanischer Vergleich jeder verschobenen Datei: nur relative Importpfade
   ändern sich. Bestehende Testkörper und Erwartungen bleiben bytegleich.
3. Export-Snapshot bleibt bytegleich; Export-Check sowie unveränderte
   Schema-/Migrationsdateien ausdrücklich prüfen.
4. Bestehendes Boundaries-Gate um die tatsächliche Bank-Fachgrenze ergänzen,
   keine neue Architektur erfinden; Max-Lines erfasst auch neu gestagte Dateien.
5. Pro Schritt Commit + Push mit grünem Pre-push-Hook (Format, Lint, Typecheck,
   Boundaries, unveränderte Tests), `NODE_OPTIONS=--max-old-space-size=1536`.
6. Komplette Postgres-Integration nachher; gleiche Testanzahl. Am Ende einmal
   komplette isolierte Browser-Suite mit `--workers=1`, nur bei freiem
   `smoke-busy-*`, eigene Sperre `smoke-busy-293` anschließend entfernen.
7. CI des exakten finalen Heads grün, erst dann ready for review; nicht mergen.

## Umsetzungsstand des ersten Schnitts

- Neun Core-Implementierungen (41–240 physische Zeilen), fünf bestehende
  Unit-Testdateien und zwölf bytegleiche CSV-/XML-Fixtures sind fachlich abgelegt.
- Drei Postgres-Implementierungen (120–221 physische Zeilen), neun bestehende
  Integrationssuiten und ihre Fixture liegen im gleichen Fachgebiet.
- `event-write-guard.ts` und `archive-system-op.ts` sind unverändert nach
  `adapter-postgres/src/guards/` verschoben. `withOrganizationTransaction` ist
  unverändert aus `database-service.ts` nach `guards/organization-transaction.ts`
  extrahiert; die bisherigen Exporte bleiben bestehen. Interne Consumer verwenden
  die neuen Pfade. Kein zusätzlicher Archiv-Check und kein Writer ist umgestellt.
- Akteurformate unterscheiden sich bereits (`|`, `#`, `:` und verschiedene
  Fallbacks). Sie werden hier nicht vereinheitlicht und bleiben bei ihren
  Fachgebieten; ein neuer öffentlicher `actorOf`-Vertrag wird nicht eingeführt.
- Zwei konkrete Bank-Fachgrenzen ergänzen dependency-cruiser, jeweils mit einer
  negativen Probe. Paketgrenzen und die bekannte Core/contracts-Abweichung bleiben
  unverändert. Die einzige bestehende Max-Lines-Ausnahme wird nicht erweitert.
- Baseline: 565 Vitest-Dateien / 3.839 Tests (3.262 bestanden, 577 übersprungen);
  Postgres-Lauf: 140 Dateien / 576 Tests (570 bestanden, sechs umgebungsbedingt
  übersprungen). Dieselben Tests sind das Nachher-Gate, keine neuen Erwartungen.
- Öffentliche Exportliste, Schema, Migrationen, Modul- und Produkt-Composition
  bleiben unverändert. Vollständige Prüfergebnisse stehen im PR #345.

## Zweiter Schnitt: Kasse und Zahlungen

- Kassenmodell und Kassenport liegen im Core unter `payments/cash/`;
  die bestehenden Kassenimplementierungen und kleinen Integrationssuiten im
  Postgres-Adapter ebenfalls. Die bisher in `payments-area.ts` deklarierten
  Kassenverträge werden unverändert weiterexportiert.
- Zahlungsbereich, Ledger, Provider-Port, Rechnungen, Erstattungen und Mahnungen
  liegen unter `payments/`. Provider-/Checkout-Port und Refund-Port sowie reine
  Refund-Regel und bestehende Ausführung sind nach Verantwortung getrennt.
  Alte Produktionspfade bleiben Re-Exports; Paketexporte bleiben unverändert.
- Größere bestehende Tests bleiben an ihren bisherigen Pfaden; nur ihre Imports
  ändern sich. Alle neu angelegten Dateien einschließlich verschobener Tests
  haben höchstens 300 physische Zeilen. Die Max-Lines-Ausnahmeliste wächst nicht.
- Vier zusätzliche Fachgrenzen mit Negativproben schützen Core-Zahlungen,
  Core-Kasse, Postgres-Zahlungen und Postgres-Kasse. Die Bank-Grenze folgt den
  neuen Ledger-/Lesehilfepfaden; bestehende Paketgrenzen bleiben erhalten.
- Nur die drei identischen API-Hilfen aus cash-desk, payments-area und
  bank-statements sind nach `api/src/guards/payment-actor.ts` gebündelt:
  `issuer#subject`, andernfalls unverändert `correlationId`. Keine Änderung
  an Authentisierung, Guards, Sperrreihenfolge oder Fallback (#318).
- #281 bleibt für späte Zahlungen/Arbeitskorb und restliche Event-zuerst-Writer
  offen. #295 bleibt für Modul-, Job-, Retention- und Sicherheitsverträge offen.
  Die bekannte Core→contracts-Abweichung wird damit nicht legitimiert.

## Dritter Schnitt: Teilnehmer-Zugang und Gedächtnis

- Persönliche Links, Portal, Step-up, E-Mail-Wechsel, öffentlicher
  Beifahrerzugang und Gruppengesundheitslöschung liegen im Postgres-Adapter
  unter `participants/access/`. Der bestehende Core-Port für E-Mail-Wechsel
  liegt ebenfalls dort. Die bisherige Audit-Hilfe und Antwortnormalisierung
  sind unverändert in eigene kleine Dateien extrahiert.
- Teilnehmergedächtnis und seine bestehenden Hilfen liegen unter
  `participants/memory/`; Teilnehmerbenachrichtigungen unter
  `participants/notifications/`. Die bestehenden Schema-Dateien bleiben
  bytegleich an ihren bisherigen Orten. Keine Retention- oder Sicherheitsregel
  wird durch die Ordnerstruktur geändert oder neu legitimiert (#295).
- Kleine bestehende Tests ziehen mit; größere Tests bleiben an ihren bisherigen
  Pfaden und ändern nur Imports. Alte Produktions- und Hilfspfade bleiben
  Re-Exports, öffentliche Paketexporte unverändert. Alle neu angelegten Dateien
  einschließlich verschobener Tests haben höchstens 300 physische Zeilen.
- Sechs Fachgrenzen mit Negativproben bilden ausschließlich die vorhandenen
  Abhängigkeiten ab. Die Zahlungsgrenze folgt den neuen Teilnehmerhilfepfaden.
  Gemeinsame Ordner verändern weder Event-zuerst-Writer (#281) noch Modul-,
  Job-, Ereignis-, Retention- oder Sicherheitsverträge (#295).
- Die bekannte Core→contracts-Abweichung bleibt ausdrücklich offen. Registrierung,
  Nennungen, Status, Warteliste, Tickets, Mail, Dokumente, Lebenszyklus,
  Organisation, Auth sowie Module/Zeitnahme sind weitere kleine R1-Schnitte.

## Ausdrücklich nicht enthalten

Neue Modul-, Job-, Retention- und Sicherheitsverträge bleiben #295 vorbehalten.
Späte Zahlungen/Arbeitskorb und restliche Event-zuerst-Writer bleiben #281.
Keine neuen Abhängigkeiten, Datenbankänderungen, Migrationen oder Test-Erwartungen.
