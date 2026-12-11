# Zahlungsbereich (#285)

„Zahlungen“ ist ein eigener Arbeitsbereich für Kasse und Nennbüro. Er arbeitet je Rechnung bzw. Nenngruppe; die Nennungsliste behält ihre Zahlungsspalte und den Filter, die Navigation führt aber nicht mehr dorthin.

## Bereiche

| Bereich | Inhalt | Rechte |
| --- | --- | --- |
| Überblick | Soll, Ist, Offen, überfällig, Erstattungen offen; Aufteilung nach Zahlungsart; Zahlungseingang pro Tag; Hinweise | `payment:read` |
| Offene Posten | Zeile je Rechnung, Filter und Suche, Einzel- und Sammelaktionen, Detailfenster mit Rechnungs-Ledger | lesen `payment:read`, buchen/erinnern/stornieren `payment:write` |
| Buchungen | Kassenbuch aller Eingänge, Erstattungen und Korrekturen, Filter, Beleg-PDF je Zeile, CSV | lesen `payment:read`, CSV nur Rolle Admin (protokolliert) |
| Erstattungen | Erstattungsaufträge (geplant, in Ausführung, fehlgeschlagen, erledigt) | lesen `payment:read`, entscheiden `payment:refund` |

Der [Kontoauszug-Abgleich](bank-reconciliation.md) (#287) ist der Bereich „Kontoauszug“ (nur mit `payment:write`; bei aktiver Überweisung, danach nur zum Zuordnen offener Zeilen). Die [Kasse vor Ort](cash-desk.md) (#288) ist als Station über den Veranstaltungsmodus erreichbar, wenn Vor-Ort-Zahlung aktiv ist und Buchungsrechte bestehen.

`payment:refund` ist neu (Rollen Admin und Kasse). Das Nennbüro sieht den Zahlungsstatus, bucht aber nicht. Die Kasse sieht nur Zahler (Name, E-Mail) und die Nennungen der Gruppe (Fahrer, Klasse, Startnummer), keine Gesundheits- oder weiteren Personendaten. Zahlungsrechte bleiben auch auf archivierten Veranstaltungen erhalten: die Buchhaltung läuft nach der Archivierung weiter (#280).

## Fälligkeit

Je Veranstaltung (`event_payment_settings`, Migration 0078):

- **Forderung ab**: `registration` (ab Anmeldung) oder `admission` (ab Zulassung, Standard).
- **Frist**: Tage nach diesem Zeitpunkt (Standard 14).
- **Deckel**: keiner, Nennschluss oder Veranstaltungsbeginn. Liegt der Deckel vor dem Zeitpunkt, wird er ignoriert.

`invoice.due_at` pflegen Datenbank-Trigger aus dieser Regel; sie ist NULL, solange die Zulassung fehlt. Eine geänderte Regel verschiebt die Fälligkeit unbezahlter, noch nicht erinnerter Rechnungen. Der Bestand wurde in der Migration nachgetragen: Zulassungszeitpunkt = erste Zulassung einer Nennung der Gruppe, sonst Rechnungsdatum bei zugelassener Gruppe, sonst keine Fälligkeit.

Die Vorlage für Erinnerungen ist das MSC-Tool: erste Erinnerung nach 5 Tagen, zweite nach weiteren 5, automatisch aus.

## Erinnerungen

Höchstens zwei freundliche Stufen, keine Mahngebühren. Stufen, Abstände und Automatik sind je Veranstaltung einstellbar (`PUT /admin/events/:id/payments/timing`, Recht `event:write`). Die Mails sind bearbeitbare Vorlagen (`payment-reminder-1`, `payment-reminder-2`) und laufen über Outbox und Mail-Layout. Der Zahlungsblock nennt nur aktive Zahlungsarten: Bankdaten nur bei Überweisung, Zahllink nur bei Online-Zahlung, „Zahlung auch vor Ort möglich“ nur bei Zahlung vor Ort.

- **Manuell**: je Rechnung oder als Sammelaktion; die nächste Stufe ergibt sich aus dem Verlauf (`invoice_reminder`).
- **Automatisch**: Worker-Job `payment_reminders` (alle 15 Minuten, nur mit Mail und Basis-URL). Er läuft je Mandant, prüft jede Rechnung unter ihrem Sperrzeitpunkt erneut (Fencing) und sendet je Rechnung und Stufe höchstens einmal (eindeutiger Index und Outbox-Schlüssel). Archivierte Veranstaltungen, Entwürfe, zurückgezogene oder abgelehnte Gruppen, bezahlte oder stornierte Rechnungen und gelöschte Kontaktdaten werden übersprungen.

## Zahlungsarten

Mindestens eine Zahlungsart ist Voraussetzung für die Veröffentlichung (Prüfliste beim Öffnen; Überweisung braucht Empfänger und IBAN). Oberfläche, Erinnerungen, Portal und Mails richten sich nach den aktiven Zahlungsarten.

In der Nennphase gilt:

- Hinzufügen ist immer erlaubt.
- Entfernen einer Zahlungsart oder Ändern der Bankverbindung ist geführt: Ohne Bestätigung antwortet der Server mit 409 und der Vorschau (offene Rechnungen, betroffene Zahler, laufende Online-Zahlungen). Mit `?confirm=payment-change` wird die Änderung übernommen und im Audit (`event_payment_audit`) festgehalten. Angefangene Zahlungen bleiben buchbar.
- Die Vorlage `payment-methods-changed` steht für die optionale Info-Mail an Betroffene bereit.

## Archivschutz

Zahlungsfristen (`event_payment_settings`) und Erinnerungsverlauf (`invoice_reminder`) sind auch direkt in der Datenbank archivgeschützt (Migration 0079). Das personenfreie `event_payment_audit` bleibt als Buchhaltungsprotokoll bewusst beschreibbar: auch ein Kassenbuch-Export nach Archivierung muss protokolliert werden.

Eine **Rechnung stornieren** ändert das Rechnungsdokument und ist auf archivierten Veranstaltungen deshalb nicht mehr möglich: die API antwortet `409` mit `reason: "archived"` (kein Datenbankfehler). **Zahlungen buchen** bleibt dagegen erlaubt, weil eingegangenes Geld verbucht werden muss. Der Archivschutz der Rechnungstabelle (`guard_archived_invoice`, 0071) erlaubt weiterhin nur die zahlungsabgeleiteten Spalten `status` und `paid_at`; er wird nicht um die Storno-Spalten erweitert.

## Geldlogik und Daten

Alle Beträge sind ganze Cent. Das Ledger (`invoice_payment`) bleibt die einzige Wahrheit; Korrekturen und Erstattungen sind Gegenbuchungen mit eigener Zeile, Methode, Akteur und Grund. Das Kassenbuch weist Eingänge, Erstattungen und Korrekturen getrennt aus (positive Beträge), der Saldo ist Eingänge minus Erstattungen minus Korrekturen. Alle Lesemodelle und Aktionen sind mandantengebunden; fremde IDs liefern 404.

Rechnung stornieren (mit Grund) geht nur ohne Zahlungen und ohne laufende Online-Zahlung. Beleg-PDFs sind deterministisch (gleiche Eingabe, gleiche Datei) und nennen sich Zahlungs- bzw. Erstattungsbeleg, nicht Rechnung.

## Dateien

- Migration `0078_payments_area.sql`; Verträge `packages/contracts/src/payments-area*.ts`
- Lesemodelle und Aktionen `packages/adapter-postgres/src/payments-*.ts`, `payment-reminders.ts`, `payment-method-guard.ts`, `payment-timing-settings.ts`; Fassade `payments-area-repository.ts`
- Routen `packages/api/src/routes/payments-area*.ts`
- Oberfläche `packages/app/src/features/payments/`
- Job `packages/worker/src/payment-reminders-task.ts`

## Migration order for the unreleased feature branches

PR #289 legal texts must land before PR #290 payments. Both branches originally
used migration 0078; payments now carries the identical legal migration as a
prerequisite, followed by 0079 payments and 0080 archive guards. Journal indices,
tags and timestamps are unique and strictly increasing. Neither branch has been
deployed. Before landing #290, merge main containing #289 and preserve this order.
A database upgraded through legal texts must still receive both payment migrations.
