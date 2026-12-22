# Nennungsdetail und Tickets

## Nennungsdetail

Die Desktop-/Tablet-Ansicht gruppiert die Daten in bearbeitbaren Karten.
„Was fehlt“ öffnet den passenden Unterlagenbereich. Rechts stehen eigenständige
Aktionsknöpfe: nächster Schritt, Kommunikation, Vor Ort, Verwalten sowie
Zulassung und Betrag. Sichtbarkeit und Ausführung verwenden unverändert die
bestehenden Berechtigungen und verfügbaren Aktionen. Eigenschaften, Startnummer,
Notizen und alle bisherigen Unterlagen-/Druckfunktionen bleiben erreichbar.

Die kompakte Handy-Ansicht verwendet weiterhin dieselben Komponenten und
Stile wie zuvor; die neuen Inhaltsstile werden nur außerhalb der kompakten
Ansicht aktiviert. Seitenleiste, Kopf und Verwaltungsdesign bleiben unverändert.

## Ticket-Warteschlange

Außerhalb der kompakten Handy-Ansicht öffnen Tickets eine Warteschlange mit
„Warteschlange“, „Meine Tickets“ und „Unzugeordnete E-Mails“. Suche (Betreff oder
Teilnehmer-E-Mail), Status, Zuständigkeit, Veranstaltung und Alter seit der letzten
Aktualisierung sowie Sortierung werden **vor** dem bestehenden 200er-Limit auf dem
Server angewendet. Bei 200 Treffern weist die Liste auf das Eingrenzen hin.
„Meine Tickets“ ermittelt die Identität serverseitig aus der bestätigten Sitzung,
nicht aus einer im Browser angegebenen Mitglied-ID.

Ab 1101 px öffnet ein einfacher Klick rechts die Vorschau. Der vorhandene
Workspace-Trenner unterstützt Ziehen und Pfeiltasten; seine Breite bleibt unter
`nennbox.preview.width` in localStorage erhalten (gemeinsam mit anderen
Verwaltungsvorschauen). „Detailseite öffnen“ setzt `ticket` und
`ticketView=detail` in der URL. Neuladen und Browser-Zurück funktionieren ebenso
wie „Zur Warteschlange“. Auf schmaleren Nicht-Handy-Ansichten öffnet ein Klick
direkt die Detailseite. Handy bleibt Liste → Detail mit den bisherigen Sheets.

Status und Zuständigkeit verwenden die vorhandene PATCH-Operation mit explizitem
Speichern. Antworten und interne Notizen verwenden unverändert die vorhandenen
Nachrichtenverträge. Nicht gespeicherte Texte werden nicht in localStorage gelegt.
Nur-Lesen blendet alle Mutationsformulare aus. Der Verlauf führt öffentliche
Nachrichten, interne Notizen sowie vorhandene Audit-Einträge chronologisch
zusammen. Automatische Statuswechsel durch neue Antworten werden zusätzlich in den
bereits vorhandenen Audit-`changes` festgehalten. Bestehende alte Audit-Einträge
werden nicht rückwirkend ergänzt. Das Teilnehmerportal bleibt unverändert und
zeigt keine internen Notizen oder Audit-Einträge.

### Bewusste Unterschiede zum statischen Entwurf

- Bestehende Ticket-Verträge enthalten weder kurze NB-Ticketnummern noch
  Fahrernamen/Startnummern. Die Liste zeigt echte Betreffe und Kontaktadressen,
  keine erfundenen Nummern oder Namen. Verknüpfte Nennungen bleiben über einen
  echten Link erreichbar.
- Status und Zuständigkeit werden mit „Speichern“ bestätigt, nicht unbemerkt bei
  jeder Auswahl geändert. Antworten/Notizen verwenden die etablierten Formulare.
- Anstelle erfundener globaler Zähler werden nur die tatsächlichen Treffer und
  offenen Tickets der aktuellen Auswahl gezählt. Der vorhandene Rechtstexthinweis
  bleibt erhalten.
- Die Tabs verwenden die vorhandene segmentierte Verwaltungsdarstellung statt
  des unterstrichenen Prototyp-Stils. Die Sortierung bleibt als beschriftetes Feld
  sichtbar; Aktionen sind Textknöpfe statt eines zusätzlichen Listenmenüs.
- Die Detailseite nutzt die vorhandene breitere Inhaltsfläche. Der Verlauf zeigt
  die vorhandenen Autorenrollen (Teilnehmer/Nennbüro), keine nicht gespeicherten
  Klarnamen. Der Antworttyp ist ein Auswahlfeld statt zusätzlicher Composer-Tabs.
- Es gibt keine funktionslosen Steuerelemente. Unzugeordnete E-Mails verwenden die
  bereits vorhandenen Zuordnungs- und Verwerfungsaktionen.

Keine Migration: Zuständigkeit und Statusverlauf existieren bereits in
`ticket.assignee_id` und `ticket_audit`. Erweitert wurden ausschließlich
Listenfilter und Audit-Inhalte sowie deren bisher im Browser fehlende Projektion.

## Verifikation

- 44 gezielte Ticket-Komponenten-/API-Tests, 30 Nennungsdetail-Regressionstests
  und vier PostgreSQL-Integrationstests einschließlich serverseitiger Filter.
- Realer isolierter Stack: Ticket-Warteschlange bei 1440/390 px inklusive
  Status-/Zuständigkeitsänderung, interner Notiz, Detail-Neuladen, Suche,
  Meine Tickets, unzugeordneter E-Mails und persistierter Trennerbreite.
- Bestehender Portal-Smoke: Teilnehmerfrage, öffentliche Antwort und Schutz
  interner Notizen. Seine notwendige Zahlungs-Fixture wird über die vorhandene
  idempotente Empfängerhilfe eingerichtet; keine Erwartung wurde abgeschwächt.
- Nennungsdetail-Smoke bei 1440/390 px; Screenshots von Entwurf und Vorher/Nachher
  wurden als Bilder geprüft. Screenshot-Verzeichnis:
  `/home/openclaw/Developer/msc/review/admin-2/`.
