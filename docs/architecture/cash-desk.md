# Kasse vor Ort (#288)

Die Station Kasse liegt im Veranstaltungsmodus des Zahlungsbereichs. Sie nutzt
bestehende Forderungen, das append-only Rechnungsjournal und die Zahlungsbelege.
Es gibt kein zweites Geld-Ledger und keine Terminal-Anbindung. Die bestehende
Einstellung `payments.onSite` aktiviert Bar **und** Karte am eigenen Terminal des
Vereins; Online-Kartenzahlungen bleiben davon getrennt.

## Berechtigungen und Lebenszyklus

`payment:write` (Admin/Kasse) ist für eigene Sitzungen und Buchungen erforderlich.
Der veranstaltungsweite Lese-Endpunkt für Abschlüsse erfordert `payment:refund` (Admin/Kasse) und bleibt nach Anonymisierung nutzbar.
Sitzungen gehören genau einem Benutzer innerhalb einer Veranstaltung und eines
Mandanten. Fremde Sitzungen sind nicht auffindbar (404); eine offene Sitzung je
Benutzer/Veranstaltung verhindert versehentlich doppelte Kassen. Die Bezeichnung
identifiziert die physische Kasse. Jeder weitere Benutzer eröffnet seine eigene.
Eine Veranstaltung mit offenen Kassensitzungen kann nicht archiviert werden (409).
Bei deaktivierter Vor-Ort-Zahlung bleibt eine eigene offene Sitzung zum Abschluss sichtbar, ohne weitere Buchungen.
Archivierte Veranstaltungen erlauben Lesen bestehender Berichte, aber weder
Eröffnung, Kassieren noch Abschluss (409 `archived`). Der normale Zahlungsbereich
bleibt für nachträgliche Buchhaltung wie bisher nutzbar.

## API und Konsistenz

- `GET /admin/events/:eventId/payments/cash`: eigene Sitzungen/Berichte.
- `GET …/cash/reports`: alle Abschlüsse der Veranstaltung für Buchhaltungsberechtigte.
- `POST` auf denselben Pfad mit `{label, openingCashCents?}`: Sitzung eröffnen oder offene zurückgeben.
- `POST …/cash/:sessionId/book` mit `{invoiceId, method, expectedOpenCents}`:
  gesamte offene Forderung bar (`cash`) oder mit Karte (`card`) kassieren.
- `POST …/cash/:sessionId/close` mit `{countedCashCents}`: endgültiger Abschluss.

Beträge sind ganze Cent. Event-Sperre schützt gegen parallele Archivierung,
Sitzungssperre gegen parallelen Abschluss, Rechnungssperre gegen konkurrierende
Kassen/Buchungen. Der erwartete Restbetrag wird **unter** dieser Sperre mit dem
Ledger verglichen; eine veraltete Forderung wird mit 409 `conflict` abgewiesen,
nicht erneut kassiert. Buchung, Audit, Zahlungsbestätigung und Sitzungszuordnung
werden in derselben Transaktion geschrieben. Die Oberfläche lädt bei Konflikten
neu und verlangt eine erneute bewusste Auswahl. Karte wird erst nach bestätigter
Zahlung am vereinseigenen Terminal gebucht.

## Abschluss und Aufbewahrung

Migration `0085_cash_sessions` ergänzt `cash_session` und
`cash_session_payment` mit mandantengebundenen Fremdschlüsseln. Der Abschluss
speichert Netto-Summen der in dieser Station erfassten Einnahmen je Zahlungsart,
Anfangsbestand (Wechselgeld), gezählten Barbestand und Differenz `Ist - Soll`.
Der Anfangsbestand ist eine vom Lead bestätigte bewusste Scope-Erweiterung gegenüber #288, keine ursprünglich spezifizierte Anforderung. Er ist eine nichtnegative Integer-Cent-Zahl (Standard 0).
Bar-Soll ist Anfangsbestand plus Bareinnahmen abzüglich Korrekturen vor Abschluss.
Der Abschluss sperrt alle verknüpften Rechnungen in UUID-Reihenfolge, bevor er summiert. Der DB-Trigger friert dabei die IDs der vorhandenen Gegenbuchungen in `closed_reversal_ids` ein. Geschlossene Berichtszeilen verwenden ausschließlich diese Mitgliedschaft, nicht die Transaktionszeit der Gegenbuchung; auch verspätete oder rückdatierte Korrekturen verändern Liste und PDF nicht. Berichte sind
Einnahmeberichte dieser Sitzung, keine vollständigen Steuer-/Fiskalkassen.
Erstattungen und Korrekturen laufen weiterhin über den Zahlungsbereich und
schreiben abgeschlossene Einnahmeberichte nicht rückwirkend um.

Eröffnungen werden mit `cash_session_opened`, Abschlussdaten mit `cash_session_closed` im bestehenden Zahlungs-Audit
protokolliert. Datenbank-Trigger verhindern Änderungen abgeschlossener Sitzungen,
Umhängen/Löschen ihrer Buchungszuordnungen und direktes Löschen von Sitzungen.
Nur das Löschen des zugehörigen Events im regulären Aufbewahrungsprozess darf
kaskadieren. Archivschutz gilt auch auf Datenbankebene. Wiederholter Abschluss
liefert bei gleichem Zählbetrag denselben gespeicherten Bericht, niemals neu berechnete Summen; ein anderer Betrag wird mit 409 abgewiesen.
Trigger prüfen zusätzlich den Snapshot gegen Netto-Ledger und Anfangsbestand und verbieten bereits geschlossen angelegte Sitzungen.
Quittungen stammen aus dem bestehenden deterministischen PDF-Beleg-Endpunkt.

## Grenzen

Keine Lastschrift, keine Stripe-Terminal-Integration, keine automatisierte
Terminalbestätigung. Vor-Ort-Zahlung ist derzeit eine gemeinsame Einstellung
für Bar/Karte, keine getrennte Konfiguration. Rückgaben und Storno bleiben im
bestehenden Buchhaltungsbereich; sie verändern keine abgeschlossenen Berichte.

Die Identitätslöschung ersetzt Akteur/Bezeichnung der Kassensitzungen durch sitzungsbezogene anonyme Werte; der eng begrenzte Wartungspfad lässt Beträge und Abschluss unverändert. Sowohl Eröffnungs- als auch Abschluss-Audits verlieren den persönlichen Akteur. Nach zehn vollen Kalenderjahren werden diese Felder unabhängig von der Teilnehmerphase bereinigt.
