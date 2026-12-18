# Kontoauszug-Abgleich (#287)

Der Bereich „Kontoauszug“ im Zahlungsbereich liest Bankumsätze ein und schlägt vor, welche
Rechnung eine Überweisung bezahlt. **Es wird nie ohne Bestätigung gebucht.** Gebucht wird
ausschließlich über das bestehende Rechnungsjournal (`invoice_payment`,
`recordPaymentInTransaction`); es gibt kein zweites Geld-Ledger. Es gibt keine
FinTS-Anbindung. Edition: gemeinsamer Kern für Community und Cloud, kein Modul, kein
Entitlement. Der Bereich erscheint nur für `payment:write` und nur, wenn für die
Veranstaltung die Zahlungsart Überweisung aktiv ist (`activeMethods.transfer`); der Import
verlangt das auch serverseitig. Wird Überweisung nach dem Import abgeschaltet, bleibt der
Bereich erreichbar, solange nicht gebuchte Zeilen da sind: Zuordnen und Ignorieren gehen
weiter (angefangene Zahlungen bleiben buchbar), nur der Import verschwindet. Die Vorschau
beim Entfernen der Zahlungsart nennt diese Zeilen (`impact.openBankLines`) und verlangt eine
Bestätigung.

## Ablauf

1. **Datei wählen** (CAMT.053-XML oder CSV, höchstens 2 MB und 5.000 Gutschriften).
   `POST …/payments/bank/preview` liest die Datei, ohne etwas zu speichern, und zeigt
   Gutschriften, Summe, bereits importierte Zeilen, übersprungene Buchungen und die ersten
   Zeilen. Bei CSV werden Trennzeichen, Kodierung (UTF-8 oder Windows-1252), Kopfzeile
   (Banken schreiben Vorspann davor) und Spalten erkannt; sonst oder zur Korrektur wählt
   die Person Buchungstag, Betrag, Verwendungszweck und Zahlername selbst (optional auch
   ein Soll/Haben-Kennzeichen und eine Statusspalte).
2. **Importieren** (`…/bank/import`): speichert die als Gutschriften erkannten Zeilen. Negative Beträge, CAMT-Belastungen und -Stornos,
   nicht gebuchte Posten und Nullbeträge werden gezählt und verworfen. Bei CSV gilt das bei
   aktiver Spaltenzuordnung auch für vorgemerkte Umsätze (Statusspalte, z. B. DKB „Vorgemerkt“, Sparkasse „Umsatz
   vorgemerkt“) und für Belastungen bei vorzeichenlosen Beträgen: Hat die Datei eine
   Soll/Haben-Spalte („S“/„H“, klassischer Volksbank-Export), zählt nur ein ausdrückliches
   „H“/„Haben“ als Gutschrift; „S“, unbekannte oder leere Kennzeichen werden verworfen.
   Die Spalten werden aus der Kopfzeile erkannt, auch wenn die manuelle Spaltenwahl sie
   nicht nennt; nur ein ausdrücklich gewähltes „Keine“ schaltet sie ab. Die UI warnt dann deutlich:
   Ohne diese Filter können positive Soll-Beträge bzw. vorgemerkte Umsätze als
   Gutschriften eingelesen werden; die Vorschau muss vor dem Import geprüft werden. Bei CAMT wird die strukturierte Gläubigerreferenz
   (`Strd/CdtrRefInf/Ref`) auch bei vorhandenem Freitext an den gespeicherten Verwendungszweck
   angehängt, wenn dieser sie nicht schon enthält; nur dieser Text dient später dem Abgleich.
   Die Rohdatei wird
   nicht gespeichert.
3. **Zuordnen:** Die Liste (`GET …/bank?bucket=`) berechnet die Vorschläge bei jedem Lesen
   neu gegen die aktuellen Rechnungen der Veranstaltung. Es gibt keinen gespeicherten
   Vorschlag, der veralten könnte.
4. **Bestätigen** (`…/bank/lines/:id/confirm` mit `invoiceId`), **Ignorieren** (mit Grund)
   oder wieder **Öffnen** (ignorierte Zeilen, und gebuchte Zeilen, deren Zahlung im
   Zahlungsbereich per Gegenbuchung storniert wurde). Eine gebuchte Zeile mit bestehender
   Zahlung ist endgültig; Korrekturen laufen wie bisher über die Gegenbuchung
   (`correct()`). Nur die volle negative Gegenbuchung auf derselben Rechnung mit gleicher
   Zahlungsart und Audit-Aktion `reversal` zählt; eine echte manuelle Rücküberweisung
   (`refund_manual`, auch vollständig) gibt die Bankzeile niemals frei. Die gemeinsame
   SQL-Funktion `bank_payment_is_corrected` definiert dies für Trigger und alle Abfragen. Danach gilt die Zeile als „storniert“ (eigene Ansicht „Storniert“, in
   `unassignedBankLines` und in der Summe „noch nicht gebucht“ enthalten), bis sie wieder
   geöffnet und neu zugeordnet wird. Das Öffnen prüft die Gegenbuchung unter der
   Rechnungssperre (Reihenfolge Veranstaltung → Zeile → Rechnung) und schreibt
   `bank_line_reopened` mit der alten `paymentId`. `already_booked_elsewhere` zählt
   stornierte Buchungen nicht.

## Implementierungsablage (R1, Part of #293)

Core-Parser, Normalisierung, Hash, Matching, Repository-Port sowie ihre Tests und
Testdateien liegen unter `packages/core/src/payments/bank/`. Die drei
Postgres-Implementierungen und ihre Integrationssuiten mit gemeinsamer Fixture liegen
unter `packages/adapter-postgres/src/payments/bank/`. Die bisherigen flachen
Produktionspfade bleiben kompatible Re-Exports; interne Consumer verwenden die neuen
Pfade. API, Schema, Migrationen und Produkt-Composition bleiben unverändert.

Das Boundaries-Gate erlaubt dem Core-Bankbereich nur den vorhandenen RequestContext
außerhalb des Fachgebiets. Die Postgres-Implementierungen verwenden weiterhin nur
Datenbanktypen, vorhandenes Rechnungsledger und Zahlungs-Lesehilfen; Tests/Fixtures
dürfen bestehende Integrationshilfen verwenden. Negative Grenzproben sichern diese
kleinen Grenzen. Dies ist kein neuer Zahlungs- oder Modulvertrag.

Vorhandene Archiv-Hilfen und die unveränderte Mandanten-Transaktionsfunktion liegen
in `adapter-postgres/src/guards/`. Sperren, SQL und Fehler bleiben gleich; fehlende
Event-zuerst-Writer aus #281 werden dadurch nicht umgestellt. Unterschiedliche
Akteurformate und Fallbacks werden ausdrücklich nicht vereinheitlicht.

## Zuordnungsregeln (`core/src/payments/bank/bank-matching.ts`)

| Stufe | Bedingung |
| --- | --- |
| **sicher** | Die normalisierte `paymentReference` der Rechnung (nur Buchstaben und Ziffern, mindestens 8 Zeichen) steht im Verwendungszweck **und** der Betrag ist genau der offene Betrag, genau eine Rechnung. |
| **prüfen** | Referenz stimmt, Betrag niedriger (Teilzahlung, buchbar) oder höher (Überzahlung, **nicht** buchbar); oder Vorname und Nachname des Zahlers der Rechnung stehen im Namen des Zahlers der Bank (beliebige Reihenfolge, Umlaute/ß/Akzente normalisiert) und der Betrag ist genau der offene Betrag, genau eine Rechnung. |
| **nicht zuordenbar** | Kein oder mehrdeutiger Treffer, Rechnung bereits bezahlt (mögliche Doppelzahlung), storniert oder andere Währung. Die Zeile bleibt sichtbar und lässt sich von Hand einer offenen Rechnung der Veranstaltung zuordnen. |

## Buchen und Sperren

`confirm` läuft in einer Transaktion in der Reihenfolge **Veranstaltung (share) →
Umsatzzeile `FOR UPDATE` → Rechnung `FOR UPDATE`**, wie bei der [Kasse vor Ort](cash-desk.md).
Unter der Rechnungssperre wird der Restbetrag aus dem Ledger berechnet; ein Eingang über dem
Rest wird abgelehnt (`exceeds_open`), eine bezahlte oder stornierte Rechnung ebenso. Dann
schreibt `recordPaymentInTransaction` die Buchung (Methode `transfer`, Buchungsdatum =
Buchungstag der Bank, Grund „Kontoauszug-Abgleich vom TT.MM.JJJJ“), Rechnungsstatus,
Audit der Zahlung und Zahlungsbestätigung über die Outbox. Zwei Bestätigungen derselben
Zeile ergeben genau eine Buchung (`already_resolved`), zwei Zeilen für dieselbe Rechnung
buchen zusammen nie mehr als die Rechnung. Wurde dieselbe Bankzeile in zwei Veranstaltungen
importiert, verhindert eine Advisory-Sperre über den Zeilen-Hash die zweite Buchung
(`already_booked_elsewhere`). Buchungen sind auch für archivierte Veranstaltungen möglich,
weil die Buchhaltung weiterläuft.

## Doppelimport

`line_hash` ist SHA-256 über Buchungstag, Betrag, Währung, den Zahler (normalisierte IBAN,
ohne IBAN der normalisierte Name) und den normalisierten Verwendungszweck (ohne
Groß-/Kleinschreibung, Leerzeichen und Sonderzeichen) plus laufende Nummer **gleicher**
Zeilen innerhalb einer Datei. Der Zahler gehört zur Identität, damit zwei verschiedene
Zahler mit gleichem Betrag und gleichem oder leerem Verwendungszweck („Nenngeld“) nicht
vertauscht werden, wenn eine spätere Datei den Tag in anderer Reihenfolge oder
vollständiger enthält (Datei 1 = [A], Datei 2 = [B, A] ergibt genau einen neuen Eingang, B).
Dieselbe oder eine sich überschneidende Datei erzeugt dieselben Hashes und wird als
„bereits importiert“ gezählt; zwei gleiche Zahlungen desselben Zahlers am selben Tag bleiben
zwei Zeilen. `UNIQUE (organization_id, event_id, line_hash)` sichert das auch bei
parallelen Importen ab (ein Import je Veranstaltung gleichzeitig).

Der Schutz **über Veranstaltungen hinweg** (`already_booked_elsewhere`, siehe Buchen) gilt
nur bei **identischer Quelle**: Dieselbe Gutschrift als CAMT in der einen und als CSV in
der anderen Veranstaltung trägt nicht immer denselben Verwendungszweck, Namen oder IBAN-
Schreibweise und erhält dann einen anderen Hash; das Geld wäre in beiden Veranstaltungen
buchbar. Ein Format-Wechsel ist daher kein sicherer Doppelimport-Schutz.

## Daten und Rechte

- Migration `0086_bank_statements.sql`: `bank_statement_import`, `bank_statement_line`,
  alle Fremdschlüssel mit `organization_id`. Datenbank-Trigger: Zeilen nur als `open`
  anlegen, danach nur `open → booked|ignored`, `ignored → open` und `booked → open`, wenn die
  Zahlung durch eine Gegenbuchung storniert wurde; Betrag, Hash und Datum
  sind unveränderlich; „gebucht“ verlangt eine Überweisungsbuchung über genau diesen Betrag
  auf einer Rechnung derselben Veranstaltung; Löschen nur mit der Veranstaltung.
- Lesen, Import, Bestätigen, Ignorieren, Öffnen `payment:write` (Admin, Kasse), das Recht der
  Zahlungsbuchung. Die Liste enthält IBAN, Name und Verwendungszweck Dritter (der ganze
  Kontoauszug, auch ohne Bezug zur Veranstaltung); Nennbüro, Abnahme und „Nur lesen“ sehen sie
  bewusst nicht. Nur der Zähler „nicht gebuchte Eingänge“ im Zahlungsüberblick (ohne
  Personendaten) bleibt mit `payment:read` sichtbar. Fremde Mandanten, Veranstaltungen, Zeilen und Rechnungen
  liefern 404.
- Audit in `event_payment_audit` (`bank_import`, `bank_line_booked`, `bank_line_ignored`,
  `bank_line_reopened`, ohne Zahlerdaten) und der Ledger-Audit der Zahlung.
- **Aufbewahrung:** Name, IBAN, Verwendungszweck und Bankreferenz des Zahlers sind
  Buchhaltungsunterlagen und bleiben wie Rechnungen zehn volle Kalenderjahre (ab Jahr des
  Buchungstags, `expireLegalPersonalData`), danach werden sie gelöscht; Betrag, Hash und
  Buchungsverknüpfung bleiben. Bei der Anonymisierung einer Veranstaltung werden Akteur und
  Ignoriergrund bereinigt.
- Der Hinweis „nicht gebuchte Kontoauszugsposten“ steht im Überblick
  (`attention.unassignedBankLines`).

## Parser

CAMT.053 (alle Versionen, mit und ohne Namensraumpräfix) liest `saxes`, bereits
Abhängigkeit des API-Pakets. `DOCTYPE`, Entities, Verarbeitungsanweisungen, mehr als
32 Ebenen oder 150.000 Knoten und jeder XML-Fehler brechen das Lesen ab; es werden keine
Entities oder externen Ressourcen aufgelöst. Beträge werden ohne Fließkomma in Cent
gelesen. Sammelbuchungen werden nur aufgeteilt, wenn die Einzelbeträge zusammen den
Gesamtbetrag ergeben.

## Nicht in diesem Umfang

Automatisches Buchen sicherer Treffer, gespeicherte Bankprofile je Organisation,
Aufteilen einer Zeile auf mehrere Rechnungen, Erstattung bei Überzahlung aus dem Abgleich,
Zuordnung über Orga-Code, FinTS.
