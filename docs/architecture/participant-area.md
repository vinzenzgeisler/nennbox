# Teilnehmerbereich (Community 1.0)

Der bestehende Zugang unter `/events/:slug/my-entry` bleibt ein kurzlebiger,
registrierungsgruppenbezogener Magic-Link-Zugang. Er ist kein Teilnehmerkonto
und keine veranstaltungsübergreifende Suche. Mandant, Veranstaltung und
Anmeldegruppe werden serverseitig gebunden; Browser-IDs erweitern keine Rechte.

## Oberfläche und Aufgaben

Die Übersicht beantwortet zuerst, was die Person selbst erledigen kann:
fehlende oder abgelehnte Pflichtunterlagen und ein offener Rechnungsbetrag.
Hochgeladene Unterlagen sowie Freigabeanträge sind Wartezustände, keine erneute
Upload-/Änderungsaufgabe. Starts zeigen Status, Startnummer und ggf.
Wartelistenplatz. Ankernavigation führt zu Aufgaben, Starts, Daten, Zahlung und
Veranstalternachrichten; alle Abschnitte bleiben ohne verschachtelte Navigation
zugänglich. Unterlagen zeigen vorhandene Hinweise und den letzten Dateinamen.
Es werden keine nicht konfigurierten Fristen oder Erstattungszusagen erfunden.

Der Haftverzicht wird in 1.0 vor Ort ausgedruckt und unterschrieben. Es gibt
keine Online-Unterschrift. Die bestehende Beifahrer-Einladung und deren separater
Zugang bleiben unverändert; der Fahrerzugang übernimmt keine Beifahrerrechte.

Feldrechte (`free`, `approval`, `locked`), Änderungsanträge, Nennbüro-Freigaben,
Notizen und Wartelistenplätze verwenden die vorhandenen Implementierungen aus
#264 und #255. Es entsteht keine zweite Änderungs- oder Aufgaben-Domäne.

## Datensicht und Löschung

Die Datensicht enthält nur die Angaben dieser abgegebenen Anmeldung.
Gesundheitsdaten werden nur bei bestehender Einwilligung angezeigt. Löschung
entfernt Blutgruppe und Notfallkontakt aus der Anmeldung und Änderungshistorie;
auch offene Anträge dazu werden zurückgenommen. Andere Angaben und Nennungen
bleiben erhalten.

Nach dem letzten Rückzug bleibt das normale Portal geschlossen (404).
`GET /public/driver-portal/health-erasure` liefert für eine gültige
`health_erasure_only`-Session ausschließlich eigene, nicht gelöschte Entry-IDs.
Der Client zeigt nach einem Reload nur das Löschangebot, keine Nennungsdaten,
Zahlung oder Navigation. Das DELETE verwendet das gemeinsame Ratebudget
(12 je Client/Mandant/Minute), mit Retry-After bei 429 und fail-closed bei
Limiter-Ausfall. Ablauf, Widerruf und Mandantengrenze bleiben wirksam.
Beide GET-Routen (`/public/driver-portal`, `…/health-erasure`) teilen sich ein
Budget von 60 je Client/Mandant/Minute (429 mit Retry-After, fail-closed).
Die Löschung vermerkt zurückgenommene offene Anträge im Datenverlauf
(`changeRequest:<Feld>`: pending → withdrawn), auch ohne gespeicherte Werte.

## Sitzung und Abmelden

`POST /public/driver-portal/logout` prüft den Origin (fremd: 403), widerruft die
vorgelegte Sitzung serverseitig (`revoked_at`, mandantengebunden) und löscht das
Cookie. Der Vorgang wird in `driver_portal_audit_event` (`logout`, ohne
personenbezogene Daten) festgehalten. Ein kopierter Cookie-Wert ist danach
sofort wertlos. Hash-Anker (`#abschnitt`) laden das Portal nicht neu; nur ein
neuer `#token=…` löst Einlösen und Neuladen aus. Dateinamen werden ohne
Steuer- und Bidi-Zeichen angezeigt.

Offen (Nachfolger): Die Link-Anforderung (`POST /request`) antwortet einheitlich,
verarbeitet aber nur bei passender Adresse DB und Outbox – ein theoretisches
Laufzeitunterschied-Orakel. Eine Angleichung (Dummy-Arbeit oder Entkopplung
über die Outbox) ist bewusst nicht Teil dieses PR.

## Persönliche Mail-Links und Step-up (#291)

Seit #291 trägt jede Teilnehmer-Mail einen persönlichen Anmeldelink. Das Token
(43 Zeichen base64url) steht im URL-Fragment (`/events/<slug>/my-entry#token=…`)
und wird per `POST /public/driver-portal/redeem` gegen eine Sitzung getauscht;
es landet damit weder in Referer noch in Server-Logs, und GET-voröffnende
Mail-Scanner verbrauchen nichts. Die Token-Tabelle `participant_mail_token`
verdient sich denselben Hash-at-Rest-Mechanismus wie die bisherigen
Portal-Links (`personal-link-token.ts`); es gibt bewusst keinen zweiten
Token-Stack: gemintete Mail-Token ersetzen den bisherigen Einweg-`driver_portal_link`
als Inhalt der Link-Mail, Alt-Links bleiben nur noch bis zu ihrem Ablauf
einlösbar (Rückbau der alten Tabelle ist Folgearbeit).

Gültigkeit: 30 Tage oder bis 14 Tage nach Veranstaltungsende, je nachdem was
später liegt; mehrfach nutzbar (jede Einlösung öffnet eine eigene
Geräte-Sitzung). Widerrufen werden alle Credentials einer Nenngruppe gemeinsam
(`revokeParticipantGroupAccess`): beim Adresswechsel, durch
„Überall abmelden“ (`POST /logout-all`), durch den Nennbüro-Widerruf
(`POST /admin/entries/:id/portal-access/revoke`) und durch den vollständigen
Rückzug (dann bleibt nur die auf Löschung verengte Sitzung).

Geräte-Sitzungen (`driver_portal_session.source='mail-link'`) gleiten 30 Tage
(Cookie HttpOnly, SameSite=Strict, Max-Age aus der Einlösungsquelle),
Erneuerung höchstens einmal täglich pro Sitzung. Sensible Aktionen
(Gesundheitsdaten ansehen/ändern, volle Datenansicht) verlangen Step-up: ein
Link, der höchstens 15 Minuten alt ist, oder ein 6-stelliger Code (10 Minuten,
fünf Versuche, einmalig) an die Kontaktadresse
(`POST /step-up/request`, `/step-up/confirm`). Erasure-only-Sitzungen erhalten
keinen Code und keine Step-up-Pflicht – die Gesundheitsdaten-Löschung nach
Rückzug darf nicht blockiert werden. Abgelaufene Mail-Links bieten im Portal
einen Ein-Klick-Resend an die weiterhin maskiert dargestellte Adresse
(`t***@beispiel.de`); alle Resend-Antworten sind einheitlich, um keine
Enumeration zuzulassen. Jede Einlösung, Widerrufe und Step-up-Vorgänge werden
in `driver_portal_audit_event` protokolliert (ohne personenbezogene Daten).

## Sprache und Erweiterungen

Typisierte DE/EN-Wörterbücher folgen dem bestehenden Wörterbuchverfahren des
Nennformulars. Die Sprachwahl gilt für Zugriffsmail und Portal; `?lang=en`
öffnet Englisch direkt. Fachliche Inhalte des Veranstalters werden nicht
maschinell übersetzt. CS/PL können als weitere Wörterbücher ergänzt werden,
ohne die Komponenten mit neuen Textliteralen zu verzweigen.

Das Ticket-System ist über diese Erweiterungsstelle angebunden (siehe
[Tickets](tickets.md) und [Ticket-Mail](ticket-mail.md)): „Frage stellen“ und die
Unterhaltung nutzen dieselbe registrierungsgebundene Session; reine
Löschzugänge (Gesundheitsdaten) erhalten keinen Ticketzugriff, archivierte
Veranstaltungen sind schreibgeschützt. Funktionslose Kontaktknöpfe gibt es weiterhin nicht.
Veranstaltungsübergreifendes Teilnehmer-Gedächtnis und dessen separate
Einwilligungen bleiben bei #195/#246/#247, statt die registrierungsgebundene
Session zu einem Konto zu erweitern.

## Design-Abgleich

R1/R2: Aufgaben zuerst, Starts und Nachschlagemöglichkeiten; NENNBOX-Farben,
Schriften und UI-Komponenten statt einer zweiten Designsprache.
R3: Upload/Ersetzen, Ablehnungsgrund und bestehender Zahlungsweg; Haftverzicht
bewusst vor Ort statt der Online-Unterschrift des Entwurfs.
R4: bestehende Feldrechte, Anträge und gezielter Einzelrückzug; keine erfundenen
Erstattungsregeln, kein Ticket-System.
R5: registrierungsgebundene Datensicht und Gesundheitslöschung; Vorratsdaten
für kommende Veranstaltungen sind bewusst nicht Teil dieser Lane.
R6: Link-Anforderung mit Bestätigung der Adresse, Spam-Hinweis, erneutem
Senden nach 60 Sekunden (clientseitige Wartezeit; serverseitig gilt weiter das
Anfragebudget) und Adresswechsel; Fehler- und Ladezustände, Abmelden, DE/EN,
Touch-Ziele und responsive Darstellung. Der Antwortinhalt bestätigt weiterhin
nicht, ob die Adresse eine Nennung hat. Mehrere Veranstaltungen pro Adresse,
Absage- und Nachher-Ansicht bleiben ohne Teilnehmerkonto bewusst offen.
R3 (Zahlung): Verwendungszweck, Empfänger, IBAN und BIC einzeln kopierbar.
R7: vorhandene Nennbüro-Freigaben aus #264 werden wiederverwendet; kein zweites
Nennbüro-Redesign in dieser Portal-Lane.
