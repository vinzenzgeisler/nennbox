# Datenschutz und Löschbetrieb

## Standardannahmen, rechtliche Prüfung empfohlen

Die folgenden Fristen sind Produkt-Standardannahmen, keine individuelle
Rechtsberatung. Vor dem Betrieb muss der Verantwortliche die tatsächlichen
Dokumentklassen, Rechtsgrundlagen und gegebenenfalls abweichende gesetzliche
Fristen prüfen und dokumentieren.

- Veranstaltungsdaten werden zwölf Kalendermonate nach Veranstaltungsende
  gelöscht; die Vereinsfrist ist verbindlich auf 3–36 Monate einstellbar.
  Gesundheitsdaten werden unabhängig davon nach 14 Tagen gelöscht.
- Teilnehmer-Memory ist ein eigener Zweck und setzt die eigene ausdrückliche
  Einwilligung voraus. Ohne diese Einwilligung gelten auch für abgeleitete Kopien
  die Veranstaltungsfristen. Nichtmedizinische Profildaten dürfen bei gültiger
  Einwilligung bis zur Memory-Frist bleiben: Standard 24 Monate seit letzter
  Nutzung, verbindlich 12–36 Monate (bestehende Tage-Konfiguration:
  Standard 730, Grenzen 365–1095 Tage; Schaltjahre verlängern diese Frist nicht). Widerruf löscht die Memory-Daten.
  Eine eigene Gesundheits-Memory-Einwilligung ist nicht implementiert; deshalb
  bleiben Blutgruppe und andere Gesundheitsdaten nie über die Gesundheitsfrist.
  Einwilligung der Kontaktperson ersetzt keine Einwilligung von Beifahrern oder
  Notfallkontakten.
  Bestehende Einwilligungen (Wortlaut 2026-11-27.2) bleiben gültig, wenn sie in der
  Migration eindeutig genau einer Person der Organisation zugeordnet werden
  konnten; Blutgruppe, Notfallkontakt und Beifahrer wurden dabei unwiderruflich
  gelöscht. Einwilligungen ohne eindeutige Person (Adresse von mehreren Personen
  genutzt, Person gelöscht) wurden mit ihren Memory-Daten gelöscht und müssen neu
  erteilt werden. Konfigurierte Fristen unter 365 oder über 1095 Tagen werden beim
  Start auf diese Grenzen gesetzt und im Log gemeldet.
- Tickets (Fragen und Antworten, interne Notizen) gehören zu den Teilnehmerdaten
  der Veranstaltung und werden zusammen mit ihnen
  mit der Fristlöschung entfernt. Die Gesundheitsdaten-Löschung einer Anmeldung
  erfasst Ticket-Texte **nicht**; Teilnehmende werden im Fragenformular gebeten,
  keine Gesundheitsdaten zu schicken, da Ticket-Texte auch per E-Mail zugestellt
  werden. Geparkte, nicht zuordenbare oder fehlerhafte Eingangsmails (Absender,
  Betreff, Text) und alle Eingangsdatensätze werden nach 30 Tagen gelöscht. Archivierte Veranstaltungen
  nehmen keine neuen Ticketnachrichten an.
- Rechnungen und Zahlungsbelege werden zehn volle Kalenderjahre nach Ende des
  Ausstellungsjahrs aufbewahrt (Ausstellung 2026: Löschung der Identitäts- und
  Providerbezüge am 1. Januar 2037). Der erforderliche Zahlernachweis ist der
  Rechnungsempfänger-Snapshot bei Ausstellung: Name und Postadresse, nicht der
  später veränderliche Fahrer. In NENNBOX ist der Vertragspartner der
  Nennungsgruppe der Rechnungsempfänger; abweichende Zahler müssen dort vor
  Ausstellung erfasst sein. Historische Rechnungen vor Einführung des Snapshots
  sind ausdrücklich als legacy-backfill gekennzeichnet: ihr ursprünglicher
  Ausstellungszustand lässt sich nicht nachträglich beweisen und muss nötigenfalls
  anhand externer Belege geprüft werden. Provider-IDs, Zahlungsreferenzen und
  Abgleichschlüssel haben dieselbe Höchstfrist; anonyme Beträge dürfen bleiben.
- Archivierte Veranstaltungen sind für Betriebsdaten schreibgeschützt; die
  Buchhaltung bleibt aktiv, damit nachträgliche Zahlungen und Erstattungen
  gebucht werden können. Für Aufbewahrung und Löschung ändert das nichts.
- Geschäftliche Finanzkorrespondenz wird sechs volle Kalenderjahre nach Ende
  des Versandjahrs aufbewahrt (Versand 2026: Ablauf am 1. Januar 2033).
  Zulässig sind nur Betrag, Währung, Daten, Rechnungs-/Referenznummer,
  Zahlername/-adresse und Veranstaltungsname. Gesundheitsdaten, Kündigungs-/
  Erstattungsgründe und sonstiger Freitext sind keine Aufbewahrungsausnahme.
  Die rechtliche Eignung dieser reduzierten Nachweise ist vor Ort zu prüfen.

## Backups und versionierte Objekte

Löschung in der laufenden Datenbank schreibt bestehende Backups und historische
S3-Versionen nicht um. Der Betreiber muss für sämtliche lokalen, externen und
Vor-Restore-Sicherungen eine dokumentierte, begrenzte Ablaufzeit festlegen
(Beispiel: 30 Tage), verschlüsselte Zugriffe beschränken und abgelaufene Kopien
einschließlich Replikate und Schlüssel planmäßig entfernen. Ausführung und
Wiederherstellbarkeit regelmäßig prüfen; siehe [Backup/Restore](backup-restore.md).

Für versionierte S3-Buckets zusätzlich eine Lifecycle-Regel für abgelaufene
nichtaktuelle Versionen, Löschmarker und unvollständige Multipart-Uploads
einrichten. Ein gewöhnliches DeleteObject allein entfernt alte Versionen nicht.
Object-Lock-/Aufbewahrungssperren, Replikation und externe Backups müssen in
denselben Ablaufplan aufgenommen werden.

Nach Restore bleibt die Installation für Teilnehmende, Mailversand und externe
Integrationen gesperrt. Zuerst Migrationen und überfällige Gesundheits-,
Teilnehmer-, Memory- und gesetzliche Löschläufe einschließlich Dateiwarteschlangen
ausführen und prüfen; erst dann den Zugriff freigeben. Widerrufe und bereits
ausgeführte Betroffenenlöschungen seit dem Sicherungszeitpunkt anhand eines
geschützten Löschprotokolls erneut anwenden. Ein Restore darf keine neue
Aufbewahrungsfrist auslösen.

## Rechtstext-Vorlagen und eigene Fassungen

Unter **Einstellungen → Rechtstexte** stehen Vorlagen für Datenschutz (Anmeldung
und Teilnehmerbereich), Teilnahmebedingungen, Impressum-Hinweise, ausdrückliche
Gesundheits-Einwilligung, optionale Medien-Einwilligung, Teilnehmer-Memory und den
Papier-Haftverzicht bereit. Sie sind **Vorlage, keine Rechtsberatung**. Prüfen Sie
vor Übernahme insbesondere die Vertretungsberechtigten, Registerangaben,
Veranstaltungsregeln, Empfänger, AV-Verträge und gegebenenfalls Drittlandtransfers.
Die Vorlagen begründen keine allgemeine rechtliche Freigabe für Ihren Verein.

Name, Anschrift, Kontakt und hinterlegte Impressum-/Datenschutzlinks stammen aus
**Einstellungen → Vereinsdaten**. Veranstaltungsdaten werden im Veranstaltungskontext
ergänzt. Stripe wird nur bei aktiviertem Zahlungsdienst genannt; Mail-/SMTP-Anbieter
und Hosting-/Selbsthosting-Betreiber sind entsprechend der tatsächlichen Installation
zu konkretisieren. Ein SMTP-Hostname allein bezeichnet nicht zwingend den rechtlichen
Dienstleister. Fehlende Betreiberinformationen werden nicht durch AWS-, MSC- oder
andere erfundene Anbieterangaben ersetzt.

Die Datenschutzvorlage folgt den oben beschriebenen NENNBOX-Fristen: konfigurierbare
Teilnehmerfrist (Standard zwölf Monate), Gesundheitsdaten Veranstaltungsende + 14 Tage,
Buchhaltung zehn und Finanzkorrespondenz sechs volle Kalenderjahre nach Ende des
jeweiligen Jahres, gesondert eingewilligtes Memory standardmäßig 24 Monate seit
letzter Nutzung. Die gesetzlichen Fristen sind Produktannahmen und müssen vor Ort
für die tatsächlich betroffenen Belegarten geprüft werden. Keine pauschale Verlängerung
für Gesundheitsdaten oder beliebige Notizen. Gesundheitsdaten, Beifahrerdaten und
Notfallkontakte gehören nicht ins Memory.

Die Übernahme speichert eine eigene unveränderliche Fassung. Spätere Änderungen
von Vereinsdaten oder der mitgelieferten Vorlagen überschreiben diese nicht.
Eine neue Vorlagenversion wird als verfügbares Update angezeigt; die Organisation
prüft und übernimmt sie ausdrücklich. Eigene Freitexte werden als Text, nicht als
HTML gerendert. Öffentliche Rechtstextseiten zeigen ausschließlich ausdrücklich übernommene Fassungen; unveröffentlichte Entwürfe liefern 404. Platzhalter müssen vor Veröffentlichung aufgelöst sein.
Anmeldungsnachweise speichern die akzeptierte Fassung mit Wortlaut, Version,
SHA-256 und Sprache; die Referenz umfasst die eindeutige Organisationsfassung.
Ein geänderter Text erfordert eine neue Übernahme und bei offenen Formularen eine
erneute Bestätigung. Bestehende veranstaltungsspezifische Texte bleiben zusätzlich
bestehen und werden nicht still durch Organisationsvorlagen ersetzt.

### Herkunft und Anpassung

Die Vorlagenstruktur und die Teilnahme-/Haftverzichtstexte basieren auf dem
juristisch geprüften MSC-Werkzeug: `docs/privacy/legal-texts-v1.md`,
`api/src/routes/publicLegalTextsSource.ts` und `api/src/legal/waiverContract.ts`.
Das gesamte dortige Datenschutzpaket (Inventare, VVT, Einwilligungsnachweise,
Betroffenenrechte, Löschkonzept, TOMs und RacePic-Ergänzungen) wurde berücksichtigt.
MSC-Identität, Anschrift, Register-/Steuerangaben, konkrete AWS-Infrastruktur,
Veranstaltungstermine, Versicherungsgebühren und historische Veranstaltungsart
sind keine allgemeinen NENNBOX-Fakten. RacePic-Gesichtserkennung, Fotozuordnung
und Fotografen-Shop werden hier nicht als vorhandene NENNBOX-Funktionen zugesagt.
Die neue Gesundheits-/Memory-Ergänzung und die Anpassung an die NENNBOX-Fristen
sind keine unverändert übernommene juristische Freigabe. Die vorhandenen
englischen Ausgangstexte werden strukturell getrennt gehalten; eigene deutsche
Organisationsfassungen werden niemals automatisch übersetzt.

Die API übernimmt `TICKET_IMAP_HOST` und optional `TICKET_IMAP_MAILBOX` (Standard `INBOX`) aus derselben Installation in den Datenschutzvorschlag. Zugangsdaten werden nie in Rechtstexte übernommen. Ticketnachrichten folgen der Teilnehmerfrist; geparkte Eingangsmails und Verarbeitungsdatensätze der 30-Tage-Frist.
