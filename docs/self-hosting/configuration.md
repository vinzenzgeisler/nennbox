# Konfigurationsreferenz (Community)

Alle Einstellungen kommen aus Umgebungsvariablen von **API** und **Worker**. Beide
brauchen dieselben Werte für Datenbank, Mail, Speicher und Schlüssel. Ungültige
oder unvollständige Konfiguration bricht den Start mit den Namen der betroffenen
Variablen ab; Werte erscheinen nie in der Fehlermeldung. Maßgebliche Quellen:
`packages/api/src/config.ts`, `packages/contracts/src/config.ts` (Mail) und
`packages/worker/src/server.ts`.

Für den [Docker-Stack](quickstart.md) ist `.env` die Konfigurationsdatei.
Compose setzt `DEPLOYMENT_MODE`, Datenbank-/Speicherdefaults und die gemeinsame
Proxy-Konfiguration. Der erste Start erzeugt Schlüssel, Datenbankpasswort und
Einrichtungscode unter `/data/secrets`; der Entrypoint lädt sie für API und
Worker. Ohne eigene `DATABASE_URL` wird die Verbindung zum internen PostgreSQL
aus dem erzeugten Passwort gebildet. Ohne eigene `CANONICAL_BASE_URL` gilt
`https://<NENNBOX_DOMAIN>`. Diese Werte müssen für den Standardstack nicht
manuell gesetzt werden. Nach Änderungen: `docker compose up -d`.

Der [lokale Quellcode-Stack](local-stack.md) (`bash scripts/community-up.sh`)
setzt ebenfalls alle nötigen Werte selbst, nutzt aber `.community-local/`
statt des Docker-Datenvolumes.

Geheimnisse (Schlüssel, Passwörter) gehören nie ins Repository. Die Stripe-Variablen
lassen sich zusätzlich als `<NAME>_FILE` mit Pfad zu einer Secret-Datei angeben.

## Docker-Betrieb

| Variable | Bedeutung |
| --- | --- |
| `NENNBOX_DOMAIN` | Pflicht: öffentlicher Hostname ohne Protokoll/Pfad; DNS muss den Server erreichen. |
| `NENNBOX_VERSION` | Pflicht: gemeinsamer, veröffentlichter Release-Tag für App und Web. Kein `latest`-Fallback. |
| `NENNBOX_IMAGE` / `NENNBOX_WEB_IMAGE` | Alternative Image-Repositories (ohne Tag); Standard `ghcr.io/vinzenzgeisler/nennbox` bzw. `ghcr.io/vinzenzgeisler/nennbox-web`. |
| `NENNBOX_HTTP_PORT` / `NENNBOX_HTTPS_PORT` | Veröffentlichte Host-Ports, Standard 80/443. Öffentliche Erreichbarkeit/Weiterleitung separat sicherstellen. |
| `NENNBOX_SUBNET` / `NENNBOX_CADDY_IP` | Docker-Netz des Stacks (Standard `172.29.88.0/24`) und feste Adresse von Caddy darin (Standard `172.29.88.10`). Nur ändern, wenn der Bereich mit VPN, LAN oder einem anderen Docker-Netz kollidiert; die Adresse muss im Subnetz liegen. Die API vertraut als Proxy ausschließlich dieser einen Adresse. |
| `NENNBOX_SERVER_IP` | Optional: erwartete öffentliche Server-IP-Adressen, kommasepariert, für den DNS-Vergleich unter Einstellungen › Domain. |
| `COMPOSE_PROJECT_NAME` | Standardprojekt `nennbox`; für abweichende Projekte konsistent in `.env` setzen oder in der Shell exportieren. |

SMTP ist Pflicht, siehe [Mail](#mail). Lokale Uploads liegen standardmäßig in
`/data/uploads`; Daten und Geheimnisse müssen [gemeinsam gesichert](backup-restore.md)
werden. Ein Wert in `.env` überschreibt beim App-Entrypoint den erzeugten
Schlüssel, rotiert aber nicht automatisch das Passwort einer bestehenden
PostgreSQL-Datenbank. Erzeugte Geheimnisse im normalen Betrieb nicht ersetzen.

## Pflicht

| Variable | Bedeutung |
| --- | --- |
| `DEPLOYMENT_MODE` | Für dieses Repository `community`. |
| `DATABASE_URL` | PostgreSQL-16-Verbindung. |
| `COMMUNITY_ORGANIZATION_SLUG` | Kürzel der einen Organisation der Installation. |
| `COMMUNITY_ORGANIZATION_NAME` | Anzeigename der Organisation. |
| `COMMUNITY_ORGANIZATION_TIMEZONE` | IANA-Zeitzone, z. B. `Europe/Berlin`. |
| `COMMUNITY_ORGANIZATION_LOCALE` | Sprachkennung, z. B. `de-DE`. |
| `PORT` | HTTP-Port der API, Standard `3000`. |

## Anmeldung (eingebaut, ADR 0006)

| Variable | Bedeutung |
| --- | --- |
| `STAFF_EMAIL_CODE_ENABLED` | `true` schaltet die Anmeldung per Mail-Code ein (Standard `false`). Braucht SMTP, `STAFF_EMAIL_CODE_KEY` und eine sichere `CANONICAL_BASE_URL`. |
| `STAFF_EMAIL_CODE_KEY` | 64 Hex-Zeichen, geheim. Gleicher Wert für API und Worker. Wer ihn ändert, macht offene Codes ungültig. |
| `STAFF_EMAIL_CODE_WORKER_ENABLED` | Im **Worker** auf `true`, damit Codes verschickt und abgelaufene aufgeräumt werden. |
| `SETUP_TOKEN` | Einmaliger Nachweis für den ersten Administrator unter `/setup` (32–200 Zeichen aus `A–Z a–z 0–9 _ -`). Ohne Angabe erzeugt die API beim Start eines und schreibt es ins Log. Wirkungslos, sobald es eine Mitgliedschaft gibt. Die API löscht dann die persistierte Token-Datei (auch beim Neustart nach einem Restore); `setup-link` prüft den Datenbankzustand vor der Ausgabe. Ein explizit in der Umgebung gesetztes Token sollte anschließend aus der Konfiguration entfernt werden. |
| `TEAM_INVITATION_TOKEN_KEY` | 64 Hex-Zeichen, geheim. Schützt Einladungslinks (und Mails, die an Einladungs- und Anfrage-Links hängen) und leitet die persönlichen Teilnehmer-Links und Mail-Codes ab. Ohne ihn keine Einladungen, **keine persönlichen Links in Teilnehmer-Mails und keine Mail-Codes**: Die Teilnehmerseite antwortet dann weiter einheitlich „Bitte prüfe dein Postfach“, es geht aber keine Mail raus. Die API schreibt beim Start und bei jeder betroffenen Anfrage einen Fehler ins Log. Die Docker-Distribution erzeugt den Schlüssel selbst. Gleicher Wert für API und Worker. |
| `TEAM_INVITATION_DEFAULT_SECONDS` / `_MINIMUM_SECONDS` / `_MAXIMUM_SECONDS` | Gültigkeit von Einladungen: Standard 604800 (7 Tage), Minimum 3600, Maximum 2592000. |

Die Herkunft `CANONICAL_BASE_URL` muss HTTPS sein; HTTP ist nur für `localhost` und
`127.0.0.1` erlaubt (lokale Stacks).

### Externer OIDC-Anbieter (optional, Legacy)

Nur nötig, wenn ein bestehender Identity-Dienst weiter genutzt werden soll. Ohne
`OIDC_PROVIDER=oidc` ist OIDC aus. Keycloak wird nicht mehr mitgeliefert.

| Variable | Bedeutung |
| --- | --- |
| `OIDC_PROVIDER` | `disabled` (Standard) oder `oidc`. |
| `OIDC_ISSUER_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID`, `OIDC_REDIRECT_URI` | Pflicht bei `oidc`. |
| `OIDC_BOOTSTRAP_SUBJECT` **oder** `OIDC_BOOTSTRAP_EMAIL` | Genau eine Angabe: wer der erste Administrator ist. |

Rollen- und Gruppen-Claims des Anbieters werden ignoriert; Rechte kommen nur aus der
Mitgliedschaft in der Datenbank.

## Mail

### Hilfe über GitHub – kein Support in Community

In der **Community-Edition gibt es keinen NENNBOX-Support**: kein Supportformular,
keine Supportadresse in der Oberfläche und keinen Supportversand. Hilfe gibt es
über die Dokumentation und GitHub. Im Profilmenü auf Desktop und Handy stehen
„Dokumentation“, „Fehler melden“, „Repository“ und „Changelog / Releases“ als
Links in einem neuen Tab (ohne Zugriff auf das Ursprungsfenster).

Die folgenden optionalen Variablen werden von der **API** gelesen und über
GET /runtime/bootstrap zur Laufzeit ausgeliefert; kein App-Neubau nötig.
Es sind ausschließlich absolute HTTP(S)-URLs erlaubt. Im Docker-Stack genügt ein
Eintrag in der .env (wird über env_file geladen), danach Container neu erstellen.

| Variable | Standard |
| --- | --- |
| NENNBOX_HELP_DOCUMENTATION_URL | https://github.com/vinzenzgeisler/nennbox/tree/main/docs |
| NENNBOX_HELP_ISSUES_URL | https://github.com/vinzenzgeisler/nennbox/issues |
| NENNBOX_HELP_REPOSITORY_URL | https://github.com/vinzenzgeisler/nennbox |
| NENNBOX_HELP_RELEASES_URL | https://github.com/vinzenzgeisler/nennbox/releases |

Die Dokumentation verweist bis zur eigenen nennbox.com-Dokumentation (#379) auf
die offiziellen GitHub-Docs. Forks und Self-Hoster können jeden Link ersetzen.
Bei direkter API-Komposition stehen dieselben Ziele als
ProductApiOptions.helpLinks bzw. ApiDeps.runtimeBootstrap.helpLinks zur Verfügung.

Das bestehende Supportformular ist ausschließlich für deploymentMode=cloud
vorgesehen und bleibt dort zusätzlich hinter der Support- und Mailkonfiguration.
Eine eventuell vorhandene SUPPORT_EMAIL aktiviert in Community keinen Support:
GET /admin/support/config meldet immer enabled: false und
POST /admin/support/requests antwortet ohne Versand mit HTTP 503.

### SMTP

Produktiv nutzt man einen **externen SMTP-Anbieter**, etwa das vorhandene
Vereinspostfach oder einen Dienst wie Brevo. Ein eigener Mailserver ist nicht
vorgesehen. **Mailpit** ist nur für die Entwicklung und den lokalen Stack gedacht: Es
fängt Mails ab und verschickt nichts.

| Variable | Bedeutung |
| --- | --- |
| `MAIL_PROVIDER` | `disabled` (Standard) oder `smtp`. |
| `SMTP_HOST`, `SMTP_PORT` | Server des Anbieters (z. B. Port 587 oder 465). |
| `SMTP_SECURE` | `true` für TLS von Verbindungsbeginn an (meist Port 465), sonst `false` (Standard). Bei `false` **verlangt** NENNBOX STARTTLS (TLS 1.2 oder neuer, meist Port 587); bietet der Server es nicht an, schlägt der Versand fehl, statt Zugangsdaten im Klartext zu senden. |
| `SMTP_ALLOW_INSECURE` | Nur Entwicklung: `true` erlaubt SMTP ohne Verschlüsselung. Wird nur akzeptiert, wenn `SMTP_HOST` `mailpit`, `localhost` oder eine Loopback-Adresse ist; sonst startet die Anwendung nicht. Standard `false`. |
| `SMTP_USER`, `SMTP_PASSWORD` | Zugangsdaten, nur zusammen. |
| `SMTP_FROM` | Absenderadresse der Installation. Bei Brevo und ähnlichen Diensten muss die Domain beim Anbieter verifiziert sein. |
| `SMTP_REPLY_TO` | Wird geprüft, hat aber keinen Einfluss auf den Versand. Antwortadresse und Absender je Verein stehen in den Organisationseinstellungen (`mail_from`, `mail_reply_to`). |
| `CANONICAL_BASE_URL` | Öffentliche Adresse der App ohne Pfad, Query und Zugangsdaten. Grundlage aller Links in Mails und der Origin-Prüfung der öffentlichen Seiten (persönlicher Link, Teilnehmerbereich). **Hinter einem TLS-beendenden Reverse-Proxy erforderlich** (`https://<Domain>`); der Docker-Stack setzt sie selbst. Ohne sie wird keine Mail versendet. |
| `MAIL_OUTBOX_LEASE_MS` | Nur Worker. Sperrzeit pro Mail im Postausgang, Standard 300000, muss über 90000 liegen. |

Zustellung ist „mindestens einmal“: Stürzt der Worker ab, nachdem der Server die Mail
angenommen hat, kann sie nach Ablauf der Sperre doppelt gehen. Status-Mails (Zulassung,
Zahlung, Rückzahlung, …) und die Mail-Codes laufen über denselben Postausgang.

## Ticket-Antworten per IMAP (optional)

Ohne die folgenden Variablen bleibt der Maileingang aus; Tickets im Portal und
Büro funktionieren weiterhin. Der Worker liest ein **externes** Postfach, kein
zusätzlicher Mailserver wird installiert. Bei Teilkonfiguration bricht er ab.
Die bestehende SMTP-Konfiguration bleibt für ausgehende Antworten erforderlich.

| Variable | Bedeutung |
| --- | --- |
| `TICKET_IMAP_HOST`, `TICKET_IMAP_PORT` | Pflicht bei Aktivierung: externer Mailserver und Port. |
| `TICKET_IMAP_TLS` | Explizit `true` für direktes TLS (meist 993), `false` für **verpflichtendes STARTTLS**. Zertifikatsprüfung bleibt an; kein Klartextmodus. |
| `TICKET_IMAP_USER`, `TICKET_IMAP_PASSWORD` | Pflicht: eigener Postfachzugang; Passwort alternativ als `TICKET_IMAP_PASSWORD_FILE`. |
| `TICKET_IMAP_MAILBOX` | Ordner, Standard `INBOX`. Nur ungelesene Nachrichten werden verarbeitet. |
| `TICKET_IMAP_POLL_INTERVAL_MS` | Abstand nach jedem Durchlauf, Standard 60000; erlaubt 10000–3600000. Pro Durchlauf höchstens 50 Mails. |
| `TICKET_IMAP_AUTHSERV_ID` | Pflicht bei aktiviertem IMAP: die Kennung (authserv-id), die der empfangende Mailserver am Anfang seines `Authentication-Results`-Headers schreibt (z. B. `mx.example.org`). Nur dieser Header zählt, und nur sein eigenes `dmarc=`-Ergebnis. Der Anbieter muss gefälschte Header mit dieser Kennung entfernen und DMARC prüfen. Ohne bestätigten Absender wird die Mail nicht in die Unterhaltung übernommen, sondern zur Prüfung im Büro geparkt. |
| `TICKET_IMAP_ORGANIZATION_ID` | Cloud: UUID des Postfachmandanten. Community: optional, muss dem konfigurierten Verein entsprechen. Signierte Antwortadressen werden nur für diesen Mandanten vergeben; andere Mandanten behalten ihre normale Antwortadresse. |
| `TICKET_REPLY_DOMAIN` | Pflicht: eigene Antwortdomain; der Anbieter muss alle `t+…`- und `m+…`-Empfänger dieser Domain im Postfach zustellen (Catch-all/entsprechende Alias-Regel). Nicht mit der SMTP-Absenderdomain verwechseln. |
| `TICKET_REPLY_KEY` | Pflicht: 64 zufällige Hex-Zeichen, geheim; alternativ `TICKET_REPLY_KEY_FILE`. Rotation macht bisher versandte Antwortadressen ungültig. |

Compose reicht diese Werte aus `.env` an den Worker durch. Secret-Dateien müssen
im Container lesbar sein (z. B. unter `/data/secrets`). Keine Werte in Logs oder
Repository ablegen. Ein verlorener/abgewiesener DMARC-Nachweis (z. B. Weiterleitung)
führt zur internen Prüfung, nicht zur Veröffentlichung. Ungültige Antworten,
HTML ohne Klartext und Anhänge werden ebenfalls nicht übernommen; Größenlimit
256 KiB roh und 32 KiB Klartext. Eine einzelne fehlerhafte Mail blockiert das
Postfach nie: Sie wird als „nicht verarbeitet“ vermerkt, als gelesen markiert, und
der Durchlauf geht weiter. Das Büro sieht geparkte und fehlerhafte Mails mit
Absender, Betreff und bereinigtem Text unter „Nicht zugeordnete E-Mails“ und kann
sie einem Ticket zuordnen oder verwerfen. Alle Eingangsdatensätze werden nach
30 Tagen gelöscht, wenn der Worker läuft. Mit aktivem IMAP ersetzt die signierte
Antwortadresse die Antwortadresse des Vereins bei allen Mails an Anmeldegruppen. Details: [Ticket-Mail](../architecture/ticket-mail.md).

## Online-Zahlung (Stripe)

Alle drei Schlüssel zusammen oder keiner; ein Teil davon ist ein Konfigurationsfehler.
Schritt für Schritt (Schlüssel, Webhook, Testmodus, Zahlungsarten, Content Security
Policy): [Stripe-Anleitung](stripe-payments.md). Architektur:
[Zahlungen](../architecture/payments.md).

| Variable | Bedeutung |
| --- | --- |
| `STRIPE_SECRET_KEY` | Geheimer API-Schlüssel (`sk_…`). |
| `STRIPE_PUBLISHABLE_KEY` | Öffentlicher Schlüssel, muss mit `pk_test_` oder `pk_live_` beginnen. |
| `STRIPE_WEBHOOK_SECRET` | Signaturgeheimnis des Endpunkts `/webhooks/stripe`. |
| `STRIPE_API_BASE_URL` | Nur für Tests (z. B. `stripe-mock`). Im Betrieb nicht setzen. |
| `PAYMENT_REFUND_RETRY_AFTER_MS` | Nur Worker. Wartezeit, bevor unfertige automatische Rückzahlungen wiederholt werden. Standard 600000, mindestens 60000. |

## Dateispeicher (Uploads, Dokumente)

| Variable | Bedeutung |
| --- | --- |
| `STORAGE_PROVIDER` | `disabled` (Standard), `local` oder `s3`. Muss in API und Worker gleich sein. |
| `STORAGE_LOCAL_ROOT` | Pflicht bei `local`: Verzeichnis für Dateien. In das Backup aufnehmen. |
| `STORAGE_S3_BUCKET` | Pflicht bei `s3`. |
| `STORAGE_S3_REGION`, `STORAGE_S3_ENDPOINT` | Optional; mit Endpunkt wird für MinIO u. ä. Path-Style verwendet. |
| `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` | Nur zusammen; ohne beide gilt die Standard-Anmeldekette der Umgebung. |
| `REGISTRATION_UPLOAD_RETENTION_DAYS` | Nur Worker. Wie lange Uploads unbestätigter Nennungen liegen bleiben (1–365, Standard 7). |

## Öffentliche Nennung und Proxy

| Variable | Bedeutung |
| --- | --- |
| `PUBLIC_REGISTRATION_ORG_LIMIT` | Anfragen pro Fenster, Client und Organisation. Standard 60. |
| `PUBLIC_REGISTRATION_EVENT_LIMIT` | Anfragen pro Fenster, Client, Organisation und Veranstaltung. Standard 8. |
| `PUBLIC_REGISTRATION_WINDOW_SECONDS` | Länge des Fensters, Standard 60. |
| `TRUSTED_PROXIES` | Kommagetrennte IPs/CIDRs von Reverse-Proxys, deren `X-Forwarded-For` vertraut wird. Nur setzen, wenn die API ausschließlich über diese Proxys erreichbar ist. Leer: direkte Adresse. Nur von diesen Proxys werden zusätzlich `X-Forwarded-Proto` und `X-Forwarded-Host` ausgewertet (relevant für die Origin-Prüfung, wenn keine `CANONICAL_BASE_URL` gesetzt ist); von allen anderen Absendern werden sie ignoriert. |

Überschreibungen je Organisation und Veranstaltung:
[öffentliche Nennung](../architecture/public-registration.md#rate-limit-overrides).

## Datenschutz: Teilnehmer-Gedächtnis

Wie lange wiederkehrende Teilnehmende gespeichert bleiben, siehe
[Datenschutz Teilnehmer-Gedächtnis](../security/participant-memory-privacy.md).

| Variable | Bedeutung |
| --- | --- |
| `PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS` | Standard-Inaktivitätsfrist 730 Tage (24 Monate); nur 365–1095 Tage; Werte außerhalb werden beim Start auf die Grenze gesetzt und im Log gemeldet (kein Startabbruch). |
| `PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS` | Untergrenze für Einstellungen, 365 Tage (12 Monate); kleinere Werte werden auf 365 gesetzt (Warnung im Log). |
| `PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS` | Obergrenze für Einstellungen, 1095 Tage (36 Monate); größere Werte werden auf 1095 gesetzt (Warnung im Log). |

## Nur für Tests und Entwicklung

`NENNBOX_TEST_DATABASE_URL` (Integrationstests), `NENNBOX_EXPECTED_REPO` (Fork-Prüfung
von `scripts/validate-repo-identity.sh`) und die `COMMUNITY_*_PORT`-Variablen des
lokalen Stacks (siehe [lokale Anleitung](local-stack.md)).

## Datenschutz: Veranstaltungsarchive und Löschfristen

Die Löschfristen laufen automatisch im Worker, unabhängig vom Archivstatus:
Teilnehmerdaten standardmäßig zwölf Kalendermonate nach Veranstaltungsende,
Gesundheitsdaten nach 14 Tagen. Administratoren können die Teilnehmerfrist im
Veranstaltungsbereich auf 3–36 Monate einstellen; Abschalten ist ausgeschlossen.
Die Vorschau zeigt Fristen und Datenkategorien, ohne eine Löschung auszulösen.
Unterlagen, Portalzugänge und gespeicherte Nachrichten werden mit den
Teilnehmerdaten entfernt. Dateilöschung wird bei Speicherfehlern wiederholt.
Worker und Objektspeicher müssen deshalb dauerhaft betriebsfähig bleiben.

Buchungsbelege bleiben erhalten. Nur die erforderliche Zahleridentität wird getrennt
zehn Jahre ab Jahresende aufbewahrt, finanzielle Geschäftsbriefe sechs Jahre.
Anschließend entfernt der Worker diese personenbezogenen Rechtsausnahmen.
CSV-Exporte dürfen nur Administratoren erstellen/herunterladen; Vorgänge werden
protokolliert. Archivierte Veranstaltungen sind schreibgeschützt. Endgültiges
Löschen ist nur ohne Rechnungen und mit eingegebenem Veranstaltungsnamen möglich.

Backups werden nicht nachträglich verändert. Zugriffsschutz und geregeltes
Auslaufen bleiben Betreiberpflicht. Nach Wiederherstellung zuerst den Worker
mit aktuellem Datum ausführen und ausstehende Löschungen abschließen, bevor die
Installation wieder zugänglich wird. Details:
[Architektur und Datenkategorien](../architecture/event-archive-retention.md).

Init und Migration erhalten keine pauschale `.env`: Init bekommt nur die vier optionalen Secret-Overrides, Migration nur Datenbank-Passwort und -URL. API und Worker benötigen die Anwendungseinstellungen; die PostgreSQL- und Caddy-Dienste erhalten bereits explizite Variablen.

## Passkeys und angemeldete Geräte (Community)

Nach der Anmeldung per E-Mail-Code lassen sich unter **Konto → Sicherheit**
mehrere benannte Passkeys hinzufügen, umbenennen und entfernen. Die Anmeldung
verwendet WebAuthn über `@simplewebauthn`; unterstützte Browser bieten zusätzlich
Autofill an. Der E-Mail-Code bleibt als Rückfallweg erhalten. Das Hinzufügen
benötigt eine echte Anmeldung in den letzten fünf Minuten oder eine frische
Bestätigung per E-Mail-Code bzw. vorhandenem Passkey, gebunden an genau diese Sitzung. Normale Aktivität oder
eine Anmeldung auf einem anderen Gerät verlängern dieses Fenster nicht. Bei
Ablauf wird der Code direkt im Sicherheits-Sheet eingegeben oder ein vorhandener
Passkey verwendet. Danach wird das Hinzufügen ohne Abmeldung und Seitenwechsel fortgesetzt.
Der automatisch vorgeschlagene Gerätename lässt sich anschließend umbenennen.

`CANONICAL_BASE_URL` bestimmt den erlaubten Origin und dessen Hostname die RP-ID.
Für produktive Passkeys ist HTTPS erforderlich (lokales Loopback ist die
Browser-Ausnahme: `localhost`, nicht die IP `127.0.0.1` als RP-ID). Bei IP-Adressen
(auch HTTPS/IPv6) oder ungeeigneten Hosts deaktiviert der Server Passkeys; die
Anmeldung bietet sie nicht an und die Sicherheitsseite erklärt den Rückfallweg.
Frontend-Origin und Canonical-Origin müssen übereinstimmen, auch im Test-Harness.
Hostwechsel machen bestehende Passkeys auf dem neuen Host
unbrauchbar: vorher einen funktionierenden Mail-Zugang sicherstellen und danach
Passkeys neu registrieren. Challenges sind serverseitig, einmalig und fünf Minuten
gültig; private Schlüssel verlassen das Gerät nicht.

Unter **Angemeldete Geräte** lassen sich einzelne oder alle anderen Sitzungen
abmelden. Rollenwechsel und deaktivierte Mitgliedschaften widerrufen alle
Sitzungen des betroffenen eingebauten Kontos atomar; eine neue Anmeldung ist
erforderlich und Berechtigungen werden erneut aus der Mitgliedschaft ermittelt.
Bei mehreren Organisationen betrifft dieser vorsichtige Widerruf das ganze Konto.
Sitzungen laufen weiterhin nach zwölf Stunden Inaktivität bzw. spätestens nach
30 Tagen ab. Passkey- und Widerrufsereignisse werden ohne Schlüsselmaterial auditiert.
Frühe abgewiesene Passkey-Anmeldungen und Limit-Treffer erscheinen als begrenzte
prozesslokale Aggregate im Server-Log (höchstens eine Ausgabe je Minute und Worker,
beim nächsten Versuch). Sie enthalten nur Zähler, keine Credential-IDs, Challenges,
Sitzungstokens, E-Mails oder User-Agents; sie ersetzen keine persistente Sicherheitsmetrik.

## Optionales Passwort (Community 1.0)

Unter **Konto → Sicherheit → Passwort** kann jede Person zusätzlich zum
E-Mail-Code bzw. Passkey ein Passwort festlegen oder ändern. Das ist freiwillig
pro Konto; bei aktivierter integrierter Anmeldung ist keine weitere
Umgebungsvariable nötig. Erforderlich sind mindestens 15 Zeichen und ein
Passwort außerhalb der lokalen häufige-Passwörter-Liste. Lange, einzigartige
Passphrasen werden empfohlen. Die Mindestlänge folgt NIST SP 800-63B-4 für
Ein-Faktor-Anmeldung. Unicode wird NFC-normalisiert, nicht beschnitten; es gibt
keine Pflicht zu Sonderzeichen, Ziffern oder regelmäßigen Änderungen. Einfügen
und Passwortmanager bleiben erlaubt. Der Server verwendet Argon2id (64 MiB, drei
Durchläufe, vier Lanes), zufällige Salts und zeitkonstante Bibliotheksprüfung.

Passwortänderungen brauchen eine Anmeldung oder sitzungsgebundene Bestätigung
in den letzten fünf Minuten. Bei Ablauf kann die Identität direkt im
Sicherheits-Sheet per Code oder vorhandenem Passkey bestätigt werden. Nach dem
Speichern werden frühere Sitzungen widerrufen und die aktuelle Sitzung rotiert.
**Passwort vergessen?** auf der Anmeldeseite
fordert einen E-Mail-Code an. Nach erfolgreichem Zurücksetzen werden alle
bisherigen Geräte-Sitzungen dieses Kontos widerrufen; die Person erhält eine
neue Sitzung. Andere Konten und deren Vereinsmitgliedschaften bleiben unverändert.
Code-Verbrauch und Änderung erfolgen atomar: Bei einem Speicherfehler bleibt
der Code für einen erneuten Versuch gültig. Deshalb muss der Mailversand auch
bei Passwortnutzung funktionieren.

Fehlversuche werden je normalisierter Adresse und IP im gemeinsamen
PostgreSQL-Ratenlimit begrenzt (fünf bzw. dreißig Versuche je fünfzehn Minuten,
kontinuierlich aufgefüllt). Unbekannte Adressen, Konten ohne Passwort, falsche
Passwörter und ausgeschöpfte Budgets liefern dieselbe Fehlantwort. Mail-Code
und Passkey bleiben unabhängig nutzbar. Es gibt keinen externen Passwort-
Prüfdienst. Audits speichern keine Passwörter, Passwort-Hashes, Codes oder Tokens.

Externer serverseitiger OIDC ist ausdrücklich nicht im Community-1.0-Umfang.
Vollständige Cloud-Parität und Cloud-Sitzungskontext bleiben in #248 offen.
