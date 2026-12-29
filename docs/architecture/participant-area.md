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
Wartelistenplatz. Die Bereichsnavigation führt zu Übersicht, Nennung, Unterlagen, Zahlungen und
Einstellungen; Änderungsanträge und Veranstalternachrichten sind über die
Bereichskarten erreichbar. Mobil bietet die Übersicht eine Bereichsliste. Unterlagen zeigen vorhandene Hinweise und den letzten Dateinamen.
Es werden keine nicht konfigurierten Fristen oder Erstattungszusagen erfunden.

Der Haftverzicht wird in 1.0 vor Ort ausgedruckt und unterschrieben. Es gibt
keine Online-Unterschrift. Die bestehende Beifahrer-Einladung und deren separater
Zugang bleiben unverändert; der Fahrerzugang übernimmt keine Beifahrerrechte.

Feldrechte (`free`, `approval`, `locked`), Änderungsanträge, Nennbüro-Freigaben,
Notizen und Wartelistenplätze verwenden die vorhandenen Implementierungen aus
#264 und #255. Es entsteht keine zweite Änderungs- oder Aufgaben-Domäne.

## Datensicht und Löschung

Die Datensicht enthält nur die Angaben dieser abgegebenen Anmeldung.
Gesundheitsdaten werden nur bei bestehender Einwilligung und nach Step-up
angezeigt; Geburtsdatum, Anschrift, Telefon und Führerscheinnummer ebenfalls nur
nach Step-up (Abschnitt „Persönliche Mail-Links und Step-up“). Löschung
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

## Persönliche Mail-Links und Step-up (#291)

Seit #291 trägt jede Teilnehmer-Mail einen persönlichen Anmeldelink: Eingang,
Status, Zahlung, Zahlungserinnerung (1 und 2), Dokument-Rückfragen,
Ticket-Antworten, Änderungsentscheidungen und die Link-Anforderung selbst. Die
Mailtexte von Eingang und Zahlung sagen „Direkt zu deiner Nennung“; es gibt dort
keine Zugangslink-Anforderung mehr. Das Token (43 Zeichen base64url) steht im
URL-Fragment (`/events/<slug>/my-entry#token=…`) und wird per
`POST /public/driver-portal/redeem` gegen eine Sitzung getauscht. Es landet
damit weder in Referer noch in Server-Logs, und GET-voröffnende Mail-Scanner
verbrauchen nichts.

### Speicherung der Credentials

- `participant_mail_token` speichert nur `sha256(token)`.
- Die Outbox (`email_outbox.variables`) enthält **kein** Token und keinen Code,
  sondern den Pfad ohne Fragment und eine öffentliche Zufalls-Nonce
  (`accessNonce`, 43 Zeichen); die Token-ID steckt nur im Idempotenzschlüssel
  des Outbox-Eintrags. Das Token und die sechs Ziffern
  eines Step-up-Codes leitet der Worker beim Rendern per HMAC-SHA256 aus der
  Nonce ab (Schlüssel `TEAM_INVITATION_TOKEN_KEY`, Zweck `access` bzw.
  `step-up` Teil der MAC-Eingabe) und hängt `#token=` erst dann an. Dasselbe
  Muster nutzen Team-Einladung und Teilnehmer-Gedächtnis. Ein Datenbank-Dump
  oder Backup allein enthält damit keinen einlösbaren Zugang.
- Codes liegen in `participant_step_up_code` nur als Schlüssel-Hash (HMAC).
- Ohne konfigurierten Schlüssel entsteht kein Token; die Mail trägt dann den
  Pfad ohne Fragment.
- Alle Teilnehmer-Mails mit Link brauchen im Worker die Zuordnung der
  Link-Variable (`portalUrl` bzw. `linkUrl` je Vorlage), damit der relative
  Pfad gegen die kanonische Origin der Organisation absolut wird, auch bei
  `payment-reminder-1` und `-2`.

### Empfänger und Gültigkeit

- `mintParticipantMailLink` verlangt den Empfänger und erzeugt nur dann ein
  Token, wenn er (getrimmt, ohne Groß-/Kleinschreibung) der aktuellen
  Kontaktadresse der Nenngruppe entspricht (`coalesce(contact_email,
  person.email)`). Das gilt für jeden Aufrufer. Eine Ticket-Antwort an eine
  andere Adresse (Beifahrer, Eltern, Tippfehler, alte Adresse) trägt nur den
  Portalpfad ohne Token.
- Gültig sind Links 30 Tage oder bis 14 Tage nach Veranstaltungsende, je
  nachdem was später liegt, und mehrfach nutzbar (jede Einlösung öffnet eine
  eigene Geräte-Sitzung). Sie gelten nur für die eigene Nenngruppe.
- Widerrufen werden alle Credentials einer Nenngruppe gemeinsam
  (`revokeParticipantGroupAccess`): durch „Überall abmelden“
  (`POST /logout-all`), durch den Nennbüro-Widerruf
  (`POST /admin/entries/:id/portal-access/revoke`), beim Ändern der
  Kontaktadresse über `contactEmail` und durch den vollständigen Rückzug (dann
  bleibt nur die auf Löschung verengte Sitzung). „E-Mail-Adresse ändern“ im Teilnehmerbereich verlangt frischen Step-up.
  Ein Code an die neue Adresse bestätigt deren Besitz; erst danach wird die
  Kontaktadresse ersetzt und die alte Adresse informiert. Alle alten Links und
  Geräte-Sitzungen werden widerrufen, auch die bestätigende Sitzung. Neue Links
  müssen an der neuen Adresse angefordert werden. Belegte Adressen derselben
  Veranstaltung werden nicht übernommen; die Antwort verrät keine Belegung.
- Rückbau des alten Einweg-`driver_portal_link` ist Folgearbeit (#305);
  Alt-Links sind bis zu ihrem Ablauf einlösbar. Die Vereinheitlichung des Teilnehmer-Gedächtnisses bleibt separat bei #195/#246 offen.

### Sitzung

Geräte-Sitzungen (`driver_portal_session.source='mail-link'`) gleiten 30 Tage:
Aktivität verlängert `expires_at` höchstens einmal täglich, und der Server
setzt dabei in der Antwort von `GET /public/driver-portal` das Cookie mit
denselben Attributen neu (`HttpOnly; SameSite=Strict;
Path=/public/driver-portal; Max-Age=2592000`, `Secure` je nach Origin). Eine
absolute Obergrenze gibt es nicht. Eine Sitzung gehört zur Nenngruppe, nicht zur
Adresse; bei Adresswechsel werden alle Sitzungen widerrufen.

### Step-up

Ohne Step-up sieht eine Sitzung Name, Klasse, Status, Startnummer, Fahrzeug,
Unterlagen- und Zahlungsstand. Folgende Angaben verlangen ihn **serverseitig**,
jeweils für Lesen, Ändern und Leeren:

- Gesundheitsdaten (Blutgruppe, Notfallkontakt mit Name und Telefon),
- Geburtsdatum, Anschrift (Straße, PLZ, Ort), Telefon und Führerscheinnummer.

Bei einer Nennung und bei späteren Änderungen müssen Fahrer, Beifahrer und
Notfallkontakt unterschiedliche Personen sein (normalisierter vollständiger
Name); die Notfallnummer darf auch nach Entfernen von Formatierungszeichen
nicht der Fahrernummer entsprechen. Die Regel gilt ebenfalls für die separate
Beifahrer-Bestätigung. Ein Konflikt wird vor dem Speichern zurückgewiesen und
im Formular am betroffenen Feld angezeigt. Die reine Regel liegt wegen der
Frontend-Paketgrenze in `contracts` und wird vom Kern unverändert exportiert;
Server und Formulare benutzen dieselbe Implementierung. Fahrer-Patches prüfen
innerhalb der Transaktion alle aktiven Starts der Nenngruppe. Freie
Portaländerungen und beantragte Werte werden vor dem Schreiben geprüft; bei
Freigabe erfolgt die Prüfung erneut gegen den aktuellen Stand. Die separate
Beifahrer-Bestätigung prüft auch den eigenen Notfallkontakt gegen beide Personen.
Für Live-Konflikte im Änderungsformular liefert das Portal nach frischem
Step-up die Vor-/Nachnamen der Beifahrer dieser Nenngruppe, keine ihrer
Kontakt- oder Gesundheitsdaten. Ohne Step-up fehlt diese Projektion vollständig.

`GET /public/driver-portal` liefert ohne Step-up weder Werte, Rechte noch
Änderungsanträge dieser Felder; `lockedFields` nennt nur die Namen der
verdeckten Angaben. `PATCH /public/driver-portal/entries/:id` lehnt einen
geschützten Schlüssel ohne Step-up mit `403 step_up_required` ab, **bevor**
Werte verglichen werden; ein gleicher Wert antwortet also nie „unchanged“.
`DELETE …/health-data` verlangt Step-up ebenfalls. Das Portal zeigt die
verdeckten Angaben mit „Anzeigen“ und öffnet bei jeder `403` den
Step-up-Dialog.

Step-up entsteht auf drei Wegen:

1. **Sicherheitsabfrage (Standard, 24 Stunden).** Wie bei einem Paketdienst
   fragt das Portal nach der **Postleitzahl der hinterlegten Anschrift**; ist
   keine Anschrift hinterlegt, nach dem **Geburtsdatum**; fehlt beides, bleibt
   nur der Mail-Code. `POST /public/driver-portal/step-up/challenge` nimmt nur
   `{ answer }` (kein Feldname) und antwortet immer in derselben Form
   `{ confirmed, attemptsLeft }`, ohne Hinweis, was nicht stimmte. Der Vergleich
   läuft serverseitig und normalisiert (PLZ ohne Leerzeichen und Groß-/Kleinschreibung;
   Geburtsdatum `JJJJ-MM-TT` oder `TT.MM.JJJJ`) über SHA-256-Digests mit
   `timingSafeEqual`. Die gestellte Frage nennt `GET /public/driver-portal` nur
   als Art (`stepUpChallenge.kind`), nie als Wert.
   - Höchstens 5 Fehlversuche je Sitzung, atomar gezählt
     (`challenge_attempts = challenge_attempts + 1 … WHERE challenge_attempts < 5`
     vor dem Vergleich); danach nur noch der Mail-Code. Zusätzlich höchstens 15
     Fehlversuche je Nenngruppe über alle Sitzungen (ein Link löst beliebig viele
     Sitzungen ein), serialisiert über eine Zeilensperre der Nenngruppe. Bei 15
     ist die Abfrage für diese Nenngruppe **hart gesperrt**: kein Zeitfenster, kein
     gleitendes Wiederauffüllen. Neu zählt erst, nachdem ein Mail-Code erfolgreich
     eingelöst wurde (oder vor der Sperre eine richtige Antwort kam). Gezählt wird
     aus dem Audit (`challenge-fail` seit dem letzten `step-up-confirm` bzw.
     `challenge-confirm`). Beim Erreichen der Sperre geht **einmalig** eine
     Info-Mail (`driver-portal-challenge-lock`, Idempotenz-Key = Audit-Id
     `challenge-lock`) an die aktuelle Kontaktadresse: mehrere falsche Antworten,
     bei Zweifel Veranstalter kontaktieren oder „Überall abmelden“ (Link zur eigenen
     Nennung liegt bei). Ratenbegrenzung je Client: 12 je Minute.
   - Audit `challenge-fail` / `challenge-confirm` ohne Antwort- und Referenzwert.
   - **Nennbüro-Sicht (#321).** Dieselben Audit-Ereignisse erscheinen im Verlauf
     der Nennung (Reiter „Verlauf“, `GET /admin/entries/:id`, `entry:read`),
     ohne neue Tabelle und ohne Migration: `loadChallengeHistory()`
     (`participant-challenge-history.ts`) liest `challenge-fail` und
     `challenge-lock` der Nenngruppe (Mandant und Veranstaltung der Nennung) und
     fasst sie **je Sitzung und Zeitfenster** zusammen (Pause über 30 Minuten
     trennt) zu einem Eintrag „Sicherheitsabfrage: 3 falsche Antworten (12.12.,
     14:02–14:05)“, nicht je Versuch. Die Sperre ist ein eigener Eintrag. Der
     Eintrag hat nur Anzahl, Beginn und Ende (`adminHistory[].count`/`endedAt`),
     als Akteur den festen Wert `driver-portal` („Teilnehmer“). Ob die Abfrage
     gerade gesperrt ist, liefert `adminDetails.challengeLock` (gleiche
     Definition wie die Sperre selbst, `failuresSinceReset()`); sie verschwindet,
     sobald der Teilnehmer einen Mail-Code einlöst. Die Detailansicht zeigt dann
     einen Hinweis (Übersicht und Verlauf) mit dem Satz, dass der Teilnehmer die
     Sperre selbst über den Code per Mail aufhebt. Eine Entsperr-Aktion für das
     Nennbüro gibt es bewusst nicht (mögliche Folge). Antwort, Referenzwert,
     IP-Adresse und Gerät werden nirgends gespeichert und deshalb auch nie
     angezeigt: `driver_portal_audit_event` hat keine Spalte dafür
     (Integrationstest prüft Spaltenliste, Tabelleninhalt und API-Antwort).
     Die Aufbewahrung ist die des Audits; die Einträge tragen keine
     personenbezogene Kennung, die Teilnehmer-Retention anonymisiert den
     Akteur der übrigen Audit-Zeilen wie bisher. Fehlversuche des Mail-Codes
     (`step-up-fail`) sind nicht Teil dieser Sicht.
   - Erfolg öffnet 24 Stunden (`PARTICIPANT_CHALLENGE_STEP_UP_WINDOW`).
2. **Mail-Code** („Stattdessen Code per Mail“, `POST /step-up/request`,
   `/step-up/confirm`): 15 Minuten Step-up, siehe unten. Ein späterer Code
   verkürzt ein längeres 24-Stunden-Fenster nicht (`greatest`) und setzt die
   Fehlversuche der Abfrage zurück.
3. **Link** mit höchstens 15 Minuten Alter: 15 Minuten, wie bisher.

**Personenbindung.** Die Abfrage verwendet ausschließlich PLZ bzw. Geburtsdatum
der Person, deren Angaben die Sitzung zeigt: die Nenngruppe benennt genau eine
Person (Fahrer:in, Fremdschlüssel `entry_org_group_fk`); Anschrift und
Geburtsdatum werden über genau diese Gruppe gelesen. Beifahrer:innen haben
keine Portal-Sitzung und einen eigenen Zugangsweg; ihre PLZ oder ihr Geburtsdatum
schaltet nichts frei, und ihre Angaben erscheinen nie in der Sitzung der Fahrerin.
Die Freischaltung gilt je Sitzung, also nur für die Nenngruppe, deren Angabe
geprüft wurde.

Mail-Code im Einzelnen:

- Code: 10 Minuten gültig, einmalig, höchstens 5 Versuche. Der Versuchszähler
  zählt atomar (`attempts = attempts + 1 … WHERE attempts < 5`), danach scheitert
  auch der richtige Code.
- Pro Sitzung höchstens 3 Codes in 15 Minuten, pro Nenngruppe höchstens 6
  Code-Mails pro Stunde (über Sitzungen hinweg); zusätzlich Ratenbegrenzung je
  Client (Anfrage 6, Bestätigung 12 je Minute).
- Archivierte Veranstaltungen sind schreibgeschützt: Sicherheitsabfrage und
  Code-Anforderung/-Bestätigung lehnen vor jedem Schreiben ab (Ereignissperre
  zuerst, wie beim Link-Versand). Antwort wie bei einer gesperrten Abfrage
  (`{ confirmed: false, attemptsLeft: 0 }`, Code: „gesendet“ ohne Mail), die Ansicht
  nennt nur `kind: 'code'`. Geschützte Angaben bleiben dort verborgen; kein 500,
  keine uneinlösbare Code-Mail.
- Erasure-only-Sitzungen (nach vollständigem Rückzug) erhalten keinen Code,
  stellen keine Abfrage und brauchen keinen Step-up: Die
  Gesundheitsdaten-Löschung darf nicht blockiert werden.

Restrisiko Sicherheitsabfrage (Lead-Entscheid 11.12.): Wer den Link hat, kann
die Abfrage mit höchstens 15 Versuchen je Nenngruppe raten und danach keine
weiteren, bis der Inhaber einen Mail-Code einlöst; die Obergrenze ist also fest
und nicht pro Tag erneuerbar. 15 Versuche gegen eine PLZ aus einer Region mit
wenigen hundert PLZ oder ein oft öffentliches Geburtsdatum sind trotzdem kein
Beweis des Inhabers: Der Schutz ist ein Zusatz zum Link, kein zweiter starker
Faktor. Ein Angreifer kann den Inhaber außerdem auf den Mail-Code zwingen
(Aussperren der Abfrage, nicht des Zugangs). Der Inhaber erfährt es durch die
Info-Mail. Fehlversuche bleiben im internen, wertfreien Sicherheitsaudit. Ob das
Nennbüro sie künftig sehen soll, ist eine offene Owner-Entscheidung; sie werden
nicht im Nennbüro-Protokoll ausgegeben.

Restrisiko: Ein Mail-Scanner, der JavaScript ausführt und den Link per POST
einlöst, erhält bei einem Link unter 15 Minuten Alter auch den Step-up.

### Neuversand und Dedupe

Abgelaufene Mail-Links bieten im Portal einen Ein-Klick-Resend an die
maskiert dargestellte Adresse (`t***@beispiel.de`). Die Antworten sind
einheitlich, um keine Enumeration zuzulassen; neue Links gehen immer an die
aktuelle Kontaktadresse. Eine Minute lang erzeugen Link-Anforderung
(`POST /request`) und Resend pro Nenngruppe nur eine Mail; **widerrufene**
Token zählen dabei nicht. Die Sperre gilt nur dort: Jede Teilnehmer-Mail
(Eingang, Zahlung, Status …) bekommt auch innerhalb einer Minute ihren
eigenen Link.

Jede Einlösung, jeder Widerruf und jeder Step-up-Vorgang wird in
`driver_portal_audit_event` protokolliert (ohne personenbezogene Daten).
Abgelaufene Token, Codes und Sitzungen entfernt der bestehende stündliche
Retention-Lauf (siehe unten).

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
nicht, ob die Adresse eine Nennung hat. Mehrere Gruppen/Veranstaltungen pro Adresse bleiben Community 1.1: Die
Adresse ist kein Berechtigungssubjekt; eine adressweite Zusammenführung würde
die heutigen Gruppenrechte erweitern. Mehrere Starts derselben Nenngruppe
werden bereits gemeinsam angezeigt. Absage-/Nachher-Hinweise verwenden den
bestehenden Status und das Veranstaltungsende, ohne ein Teilnehmerkonto.
R3 (Zahlung): Verwendungszweck, Empfänger, IBAN und BIC einzeln kopierbar.
R7: vorhandene Nennbüro-Freigaben aus #264 werden wiederverwendet; kein zweites
Nennbüro-Redesign in dieser Portal-Lane.

## Adresswechsel und Aufräumen (#307, Community 1.0)

Der Adresswechsel verwendet die bestehenden Nonce-/HMAC-Mail-Bausteine und
gruppengebundenen Berechtigungen. Die Bestätigung ist kurzlebig, einmalig und
versuchsbegrenzt; Versand und Bestätigung haben eigene Client-Budgets.
Abgelaufene Mail-Tokens, Step-up-Codes, Adressbestätigungen und Sitzungen werden
im vorhandenen stündlichen mandantengebundenen Retention-Lauf entfernt, auch
während laufender Veranstaltungen. Lebende Credentials bleiben unverändert.
Die Sitzungsbereinigung prüft 250er-Fenster per `(expires_at, id)`-Keyset und
setzt auch nach vollständig gesperrten Fenstern fort. Event → Gruppe → Sitzung
und `SKIP LOCKED` bleiben erhalten. Pro Lauf sind höchstens
`ceil(anfängliche abgelaufene Sitzungen / 250) + 1` Fenster erlaubt; der Cutoff
bleibt fest und der Cursor erhält PostgreSQL-Mikrosekunden. Gesperrte Zeilen
bleiben für den nächsten Lauf, ohne spätere freie Gruppen zu blockieren.
Die Sicherheitsabfrage ist Sitzungszustand und verschwindet mit deren Ablauf;
ihre wertfreien Fehlversuche bleiben bis zur regulären Audit-Aufbewahrung gespeichert und sind seit #321 im Verlauf der Nennung zusammengefasst sichtbar.
Nennbüro-Widerrufe speichern den auslösenden Akteur; dessen Identität wird bei
der Teilnehmer-Retention wie die übrigen Audit-Akteure anonymisiert.

Der gesonderte Gedächtnis-Login (#195/#246) bleibt ausdrücklich außerhalb dieses
Schritts; es entsteht keine veranstaltungsübergreifende Sitzung.

## Abschluss von #278 (Community 1.0)

Nach Veranstaltungsende zeigt das Portal den Abschluss und erklärt die weiterhin
verfügbaren Funktionen (Status, Zahlungsbelege, Kontakt). Archivierte
Veranstaltungen bleiben lesbar für bereits bestehende Sitzungen; Upload,
Änderungen, Rückzug, Adresswechsel, Onlinezahlung und neue Tickets werden nicht
als nutzbare Aktionen angeboten. Neue archivierte Links sind wie bisher nicht
einlösbar. Nach Teilrückzug bleiben andere Starts derselben Anmeldung sichtbar;
der Hinweis verspricht keine automatische Erstattung. Nach letztem Rückzug bleibt
ausschließlich der bestehende Gesundheits-Löschzugang, niemals eine erweiterte
Nennungs-/Zahlungssicht.

R3 nutzt den vorhandenen Beleggenerator und die vorhandene
Wartelisten-Angebotsdomäne, R7 die vorhandenen Änderungsanträge und Entscheidungen.
Keine neuen Identitäten oder Migrationen sind für diese Oberflächen erforderlich.

Bewusst Community 1.1: adressweite Übersicht verschiedener Nenngruppen oder
Veranstaltungen; eine bloß identische Kontaktadresse ist keine Freigabe zur
Zusammenführung ihrer Sitzungen. Datenvorrat/Gedächtnis bleibt #195/#246/#247,
CS/PL #109. Der Haftverzicht wird weiterhin vor Ort unterschrieben.

### Belege und Nachrück-Angebote

`GET /public/driver-portal/payment/receipts` leitet Veranstaltung und Nenngruppe
ausschließlich aus der gültigen normalen Sitzung ab. PDF-Downloads unter
`/payment/receipts/:paymentId/pdf` prüfen die Buchung gegen diese Liste, bevor
der vorhandene Zahlungsbereich den Beleg lädt. Fremde Gruppen/Mandanten,
abgelaufene, widerrufene und reine Löschsitzungen erhalten keinen Beleg. PDFs
verwenden denselben Generator wie das Nennbüro und `private, no-store`.

`GET /public/driver-portal/waitlist-offers` zeigt nur Angebote für Wartelistenstarts
der eigenen Nenngruppe einschließlich Frist. Die Seite erklärt aktive, abgelaufene
und fehlende Angebote. Der Bestand erzeugt und verfällt Angebote bereits, besitzt
aber keinen öffentlichen Annahme-Endpunkt. Deshalb verweist die Ansicht ehrlich
auf die Bestätigung beim Nennbüro; sie erfindet keine Online-Annahme.

### Security P3

Die Link-Anforderung wartet einschließlich Lookup und Outbox-Arbeit mindestens
500 ms (monotone Uhr), auch bei unbekannter Adresse oder dedupliziertem Versand.
Langsamere DB-Arbeit wird vollständig abgewartet: Die Angleichung maskiert normale
Laufzeitunterschiede, nicht beliebige Datenbank-Stalls über 500 ms. Das bestehende
Client-Budget greift vorher. Request und Resend prüfen ihre Minutensperre nun
unter der gemeinsamen Nenngruppen-Zeilensperre, auch gegen parallele Anforderungen.
Ein unauthentifizierter Neuversand widerruft bestehende persönliche Links bewusst
nicht: Sonst könnte ein Dritter den Inhaber allein durch Kenntnis seiner Adresse
aussperren. Die vorhandenen autorisierten Widerrufswege bleiben unverändert.
429 und 503 bei Gesundheitslöschung nennen Wartezeit/erneuten Versuch statt eines
reinen Sammelfehlers. Der DELETE-Routentest sichert, dass wechselnde gefälschte
XFF-Werte von einem nicht vertrauenswürdigen Peer das gemeinsame Budget nicht
umgehen.

### Review-Korrekturen: Sammelfreigabe und Archivlöschung

Die Nennbüro-Liste liefert bei `pendingChanges=true` für die aktuelle Seite
`pendingChangeSummary` (Feldschlüssel und Antragszeitpunkt) im selben HTTP-Request.
Eine zusätzliche gebündelte Datenbankabfrage ist nach Organisation, Veranstaltung,
Nennung und Pending-Status begrenzt; Alt-/Neuwerte bleiben in der Detailansicht.
Desktop und Handy verwenden dieselben Listenzeilen wie die normale Nennungsliste.
Antippen öffnet die Übersicht mit den Einzelentscheidungen.

Gesundheitsdaten lassen sich unabhängig vom gesperrten Änderungsformular auch
im Archiv löschen. Bei abgelaufener Verifikation kann eine bestehende Sitzung
einen Mailcode bestätigen. Dessen frischer sitzungs-/gruppen-/mandantengebundener
Nachweis gilt im Archiv nur für die Gesundheitslöschung: Die normale
Step-up-Frist und Challenge-Zähler bleiben unverändert. Normale
Archivmutationen und Sicherheitsfragen bleiben gesperrt.

Lookup-/Outboxfehler der syntaktisch gültigen Linkanforderung werden intern ohne
Adresse, Token oder Rohfehler protokolliert und extern mit demselben HTTP 200
und `{"accepted":true}` beantwortet. Die Zeituntergrenze gilt auch hier.
Dokument-Uploads sind nach Absage (`rejected`, einschließlich eigener Status-IDs)
wie nach Rückzug serverseitig gesperrt.

Bekannte Grenze: Für den 500-ms-Floor liegt kein repräsentativer Lastnachweis mit
realen bekannten/unbekannten/deduplizierten Requests und zehn Gruppen vor.
Die vorhandenen Timer-Tests belegen nur den Algorithmus. Der isolierte lokale
Teststack ist kein repräsentatives Produktionslastprofil; jenseits der Untergrenze
bleiben Laufzeitunterschiede möglich. Dies ist keine Zusicherung konstanter Laufzeit.


## Neue öffentliche Oberfläche (#362)

Der Teilnehmerbereich nutzt die öffentlichen Feldbausteine und die
`Participant*`-Bausteine aus `packages/ui`. Die Kopfzeile und die getrennte,
linksbündige Menüleiste folgen Variante B des abgenommenen Entwurfs (#362).
App-CSS regelt ausschließlich die Anordnung der Bereiche.

## Navigation

- Übersicht, Nennung, Unterlagen, Zahlungen und Einstellungen sind eigene
  Bereiche. Der Zahlungsreiter bleibt auch ohne Forderung erreichbar; die Seite
  erklärt dann ausdrücklich, dass keine Zahlung fällig ist.
- Änderungsanträge gehören zur Nennung; Nachrichten sind über
  „Nennbüro kontaktieren“ erreichbar. Beide erhalten keinen zusätzlichen
  Hauptreiter. Mobil stehen Bereichsliste und Rückweg zur Übersicht bereit.
- `#portal-*` wählt nur den sichtbaren Bereich. Ein `#token=…` wird weiterhin
  ausschließlich vom Zugangshook eingelöst. Browser-Zurück und direkte
  Bereichslinks funktionieren ohne erneuten Session-Read.
- Bereits geladene Bereiche bleiben verborgen montiert, damit Feldentwürfe
  und ein laufender Checkout beim Bereichswechsel erhalten bleiben.

## Daten und Sicherheit

Begrüßung, Status, fehlende Unterlagen und offener Betrag werden nur aus der
serverseitig auf die eigene Nenngruppe beschränkten Projektion abgeleitet.
Die öffentliche Laufzeitkonfiguration liefert Vereinsnamen und Vereinslogo.
Das konfigurierte Logo hat Vorrang; nur ohne Logo verwendet der bekannte
Demo-Veranstaltungsschlüssel dasselbe Demologo wie das Nennformular. Ohne
Vereinsnamen bleibt NENNBOX der neutrale Rückfall. Die Sprachwahl ist eine
beschriftete Auswahl; der Einstellungslink zeigt die Initialen des Teilnehmers.
Es werden keine Beispieldaten oder neuen Fristen in Produktdaten übernommen.

Zugangsanforderung, geschützte Felder, Gesundheitslöschung, Freigaben, Rückzug,
Zahlungen und Sitzungsbeendigung verwenden die vorhandenen Endpunkte.
Die neutrale Zugangsantwort verrät nicht, ob eine Adresse bekannt ist.
Gesperrte Werte und Beifahrerdaten werden nicht nachgeladen oder rekonstruiert.
Die Sicherheitsentscheidung und Wartezeiten bleiben beim Server.

## Unterseiten und Feldzustände (#362, Schnitt 2)

Unterlagen zeigen den serverseitigen Prüfstatus, vorhandene Dateinamen und
Ablehnungsgründe. Ein fehlgeschlagener Upload bleibt am betroffenen Nachweis
wiederholbar. Absage, Rückzug und Archiv bieten weiterhin keinen Upload an.
Zahlungs- und Erstattungsbelege stammen ausschließlich aus gebuchten Ledgerzeilen;
sie werden nicht als Rechnung bezeichnet. Ohne Forderung erscheint keine
Zahlungsaktion. Nicht projizierte Erstattungsfristen oder Zusagen werden nicht erfunden.

Nachrichten zeigen nur ausgelieferte Mitteilungen mit vorhandenem Versandzeitpunkt.
Fragen und Antworten verwenden die bestehende autorisierte Ticket-Komponente;
im Archiv entfällt das Schreiben. Der Einstieg bleibt „Nennbüro kontaktieren“,
ohne weiteren Hauptreiter.

Zugang, neutrale Versandantwort und ungültiger Link nutzen dieselbe Teilnehmerhülle.
Sicherheitsabfrage und Code bleiben im bestehenden Dialog und verwenden dieselben
Endpunkte und serverseitigen Versuchszähler. Fehler sind mit dem jeweiligen Feld
über `aria-invalid`/`aria-describedby` verbunden und werden als Live-Fehler gemeldet.
Ein falscher Versuch schaltet keine geschützten Angaben frei.
