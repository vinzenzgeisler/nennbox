# NENNBOX

NENNBOX is an event registration and management application.
This public repository contains the shared product core, contracts, API, worker, UI,
and adapters, plus a **Community Docker stack** for self-hosting and a local test stack. **Community 1.0** (the first
productive version, [#250](https://github.com/vinzenzgeisler/nennbox/issues/250)) is
in progress: see [Was ist in Community 1.0](#was-ist-in-community-10). The repository
is not yet a Cloud platform. Cloud infrastructure,
control plane, and the separately deployed product website live in a private repository.
Internal package names use `@nennbox/*`; the public GitHub repository is `vinzenzgeisler/nennbox`.

NENNBOX is one product with one shared domain core and two explicit deployment
modes:

- **Community:** self-hosted, single tenant, exactly one organization per installation.
- **Cloud:** managed by NENNBOX, multi-tenant, with strictly isolated organizations.

Mitglieder mit Veranstaltungsbezug können im Rahmen ihrer zentralen
Backend-Berechtigungen Formular, Teilnehmerbereich, Nachrichtenvorlagen und
Farben/Texte ihrer Veranstaltung bearbeiten. Vereinswerte werden geerbt; eigene
Änderungen gelten nur für diese Veranstaltung. Automatische Status-Mails,
Asset-Uploads und Konfigurationen mit eigenen Event-Bildverweisen bleiben für
Event-Mitglieder gesperrt. Details und offene Bildabnahme:
[Review eventgebundener Einstellungen](docs/architecture/event-scoped-settings-review.md).

Administratoren steuern das freiwillige Teilnehmer-Gedächtnis unter
**Einstellungen → Nennung & Teilnehmer → Teilnehmer-Gedächtnis**. Standard ist
**Aus**. Die Oberfläche zeigt 12–36 Monate (Standard 24), die API verwendet
unverändert 365–1095 Tage (Standard 730). Friständerungen gelten auch für bereits gespeicherte
Angaben; Abschalten löscht das Gedächtnis, nicht bestehende Nennungen.
Details: [Datenschutz des Teilnehmer-Gedächtnisses](docs/security/participant-memory-privacy.md).

Unter **Einstellungen → Eckdaten & Klassen** und beim Anlegen einer Veranstaltung
lässt sich „Angebotene Sprachen“ vorbereitend speichern: Deutsch und/oder Englisch,
mindestens eine Sprache, Standard DE+EN. Tschechisch und Polnisch bleiben „in
Vorbereitung“. Neue Nennungen, gespeicherte Entwürfe und deren Wiederaufnahme
prüfen serverseitig die angebotene Sprache; Formularauswahl und Beifahrerwege
berücksichtigen sie ebenfalls. Vor dem Öffnen braucht jede angebotene Sprache
eigene Teilnahmebedingungen und erforderliche Veranstaltungs-Rechtstexte; der
Hinweis bei der Sprachauswahl führt direkt zum Editor. Portal-Aufrufe reichen
die vorbereitete Teilnehmersprache unverändert weiter. Die Autorensprache
übernommener Vereins-Rechtstexte bleibt ein eigener offener Schnitt; vollständige
Mail-/PDF-Sprachpfade folgen nach #509. Es werden keine zusätzlichen
Formularsprachen freigeschaltet. Migration 0101 begrenzt bestehende Sprachlisten
auf die vorhandenen vollständigen Event-Rechtstexte (Fallback DE), ohne Nennungen,
Entwürfe oder Zustimmungen zu ändern. Neue Events behalten den Standard DE+EN.
Details: [Event-Sprachen und verbleibende Release-Grenze](docs/architecture/event-languages.md).

Mobile Listen unterstützen horizontales Wischen innerhalb der Zeile: Die Aktion
wird aufgedeckt und erst durch Antippen ausgeführt. Vertikales Scrollen und
Pinch-Zoom bleiben nativ; die Bildschirmränder bleiben für Browser-Zurück/Vor
frei. Außenkontakt oder Scrollen schließt aufgedeckte Aktionen. Details für
Entwicklung und Abnahme: [Mobile Zeilengesten](docs/development/mobile-row-gestures.md).

The following documents form the baseline:

- [ADR 0001: editions, shared core, and deployment modes](docs/adr/0001-editions-shared-core-and-deployment-modes.md)
- [ADR 0002: product repository, clean start, and package boundaries](docs/adr/0002-product-repository-clean-start-and-package-boundaries.md)
- [ADR 0003: HTTP framework, background jobs, and database tooling](docs/adr/0003-http-jobs-and-database-tooling.md)
- [ADR 0004: Event modules and capabilities](docs/adr/0004-event-modules-and-capabilities.md)
- [ADR 0005: shared product composition](docs/adr/0005-shared-product-composition.md)
- [ADR 0006: built-in authentication](docs/adr/0006-builtin-authentication.md)
  ([implementation status and remaining work](docs/architecture/builtin-authentication.md))
- [Changelog](CHANGELOG.md) and [how to contribute](CONTRIBUTING.md)
- [Konfigurationsreferenz: alle Umgebungsvariablen](docs/self-hosting/configuration.md)
- [Startnummer und Startgeld direkt bearbeiten](docs/architecture/entry-inline-editing.md)
- [Verwaltungslinks, Browsernavigation und Zugriffsschutz](docs/architecture/admin-routing.md)
- [Erscheinungsbild: Daten, sichere Icon-Uploads und Vererbung](docs/architecture/appearance-branding.md)
- [Doppelnennungen vergleichen und paarweise entscheiden – ohne Daten zusammenzuführen](docs/architecture/duplicate-entry-comparison.md)
- [Repository and module map](docs/architecture/repository-module-map.md)
- [Teilnehmerbereich: Oberfläche, Navigation und Sicherheitsgrenzen](docs/architecture/participant-area.md)
- [ADR index](docs/adr/README.md)
- [Architecture audit (2026-12-05)](docs/architecture/architecture-audit-2026-12-05.md)
- [Historical predecessor coupling inventory](docs/architecture/current-couplings.md)
- [Required CI coverage and ownership](docs/architecture/ci-coverage.md)
- [Tenant resource inventory and isolation-test contract](docs/security/tenant-resource-inventory.md)
- [Machine-readable tenant resource inventory v1](docs/security/tenant-resource-inventory.v1.json)

## Community selbst hosten (Docker)

Fertige Images, PostgreSQL, API, Worker und Caddy mit automatischem HTTPS:
Der [Docker-Quickstart](docs/self-hosting/quickstart.md) führt von Domain und
SMTP-Zugang bis zum ersten Administrator. Auf dem Server werden Docker mit
Compose v2, Bash und die Betriebsdateien benötigt, kein Node.js oder npm.

- [Upgrade](docs/self-hosting/upgrade.md)
- [Backup und Wiederherstellung](docs/self-hosting/backup-restore.md)
- [Fehlerbehebung](docs/self-hosting/troubleshooting.md)
- [Lokaler Test mit Mailpit und Quellcode-Build](docs/self-hosting/local-stack.md)

## Documentation site

The user documentation (Astro Starlight) lives in `docs-site/` as a separate npm project; see [docs/development/docs-site.md](docs/development/docs-site.md).

## Was ist in Community 1.0

Community 1.0 ist die erste produktive Version für einen Verein pro Installation
(ein Verein, eine Datenbank). Die Änderungen stehen im [Changelog](CHANGELOG.md).

**Enthalten:**

- **Anmeldung und Team:** Anmeldung per E-Mail-Code ohne Passwort und ohne Keycloak,
  Ersteinrichtung über `/setup`, Einladungen, Rollen (u. a. Admin, Kasse).
  Einladungsmail und Annahmeseite nennen Verein, Rolle mit Aufgaben und
  Einladenden; [Datenschutz und Ablauf](docs/architecture/invitation-information.md).
- **Veranstaltung:** Geführtes Onboarding, Klassen, Startgeld, Nennzeitraum,
  Schließen, Wiederöffnen und Abschließen, Formularfelder, Teilnahmebedingungen.
- **Nennung:** Öffentliches Nennformular mit E-Mail-Bestätigung, Entwürfen,
  Bild- und Dokument-Upload, Warteliste mit Nachrücken, Fahrerportal. Fahrer,
  Beifahrer und Notfallkontakt müssen unterschiedliche Personen sein; die
  Notfallnummer darf nicht die Fahrernummer sein. Im Fahrerportal werden
  Beifahrerkonflikte erst beim Speichern serverseitig geprüft; Beifahrernamen
  werden auch nach Step-up nicht an das Portal ausgeliefert.
- **Verwaltung:** Dashboard „Heute zu tun“, Nennungsliste mit Filtern und
  Sammelaktionen, Detailansicht mit Status und Verlauf, Prüfung von Unterlagen,
  PDF-Bestätigung, deutscher CSV-Export.
  Am Desktop öffnen die Spaltenköpfe Klasse, Status und Vollständigkeit direkt
  ihre Filter; Nennung bietet Sortierung. Strg/Cmd+A wählt die sichtbare Seite
  auch ohne Tabellenfokus. [Bedienung und Filterzustand](docs/development/entry-column-filters.md).
- **Zahlung:** Stripe Payment Elements im Vereinsdesign (ohne Link/Lastschrift), Überweisung mit
  EPC-QR-Code, manuelle Zahlungserfassung, Rückzahlung per Stripe oder Überweisung.
- **Mail:** Bestätigungen und Status-Mails (Zulassung, Ablehnung, Zahlung,
  Rückzahlung, abgelehnte Unterlage, Nachrücken) über einen externen SMTP-Anbieter,
  Rundmail.
- **Betrieb:** Docker-Stack mit HTTPS, lokalem Upload-Speicher, Backup und Restore, Upgrade-Weg,
  [Konfigurationsreferenz](docs/self-hosting/configuration.md).

**Nicht Teil von Community 1.0:** Cloud/Mandantenbetrieb, ein eigener Mailserver,
Lastschrift, weitere Sprachen außer Deutsch und Englisch
([#109](https://github.com/vinzenzgeisler/nennbox/issues/109)), Vereinsseite mit
Themes ([#202](https://github.com/vinzenzgeisler/nennbox/issues/202)),
und die Domänen-Module für Zeitnahme, Lizenzen oder Helfer. Der offene Funktionsabgleich
steht in [#146](https://github.com/vinzenzgeisler/nennbox/issues/146). Der Betriebsweg mit HTTPS und Reverse-Proxy steht im
[Docker-Quickstart](docs/self-hosting/quickstart.md).

Das Teilnehmer-Gedächtnis ist für Community 1.0 vorgesehen (#401/#195). Die
bestehende getrennte Einwilligung und der organisationsgebundene Backend-Zugang
werden weiterverwendet. Nach E-Mail-Bestätigung und in den Teilnehmer-Einstellungen
führt ein neutraler Einstieg zum eigenen Gedächtnis-Mail-Link. Dort lassen sich
Angaben einzeln prüfen und übernehmen, eigene Fahrzeuge auswählen sowie eine
separate Einwilligung erteilen oder gespeicherte Kopien löschen. Bestehende
Nennungen bleiben unverändert. [Bedienweg und Oberflächenprüfung](docs/security/participant-memory-surface-review.md)
sowie [API-Prüfung](docs/security/participant-memory-ui-review.md) dokumentieren
den Stand; Vereinssteuerung und neuer Friststandard bleiben ausdrücklich offen.

## Status language

All architecture documents use these labels deliberately:

- **Current fact:** verified in the evidence snapshot; it describes what exists now.
- **Target decision:** accepted architecture for future implementation; it is not a
  claim that code or infrastructure already implements the decision.
- **Follow-up obligation:** work that must be implemented and verified before the
  affected mode can be called ready.

## What the current checks prove

The [CI workflow](.github/workflows/ci.yml) runs lint, typecheck, tests, build, the
package-boundary check, and the documentation validators. The documentation
validators check the tenant inventory, fixture, test references, global rationales,
and relative links.

## Formular-Vorschau

Unter **Einstellungen → Formular** öffnet „Formular-Vorschau“ das echte Formular
nicht veröffentlichter Veranstaltungen ausschließlich für angemeldete Admins,
ohne Speichern, Versand, Upload oder Zahlung. [Details](docs/features/registration-form-preview.md).

## Development

Community-Sitzungen verwenden serverseitig standardmäßig 7 Tage gleitende
Inaktivitätsdauer und 30 Tage absolute Dauer. Der Backend-Schnitt unterstützt
Vereinsregeln bis maximal 90 Tage und eine kurze Geräte-Sitzung von höchstens
12 Stunden. Vereinsadmins wählen unter **Einstellungen › Sicherheit › Angemeldet
bleiben** 12 Stunden, 1, 7 oder 30 Tage Inaktivität und eine absolute Obergrenze
von 1 bis 90 Tagen (Standard 30). Auf geteilten Geräten ist eine kürzere Dauer
sicherer. Die Login-Option **Auf diesem Gerät angemeldet bleiben** ist zunächst
an; ausgeschaltet gilt die kurze Geräte-Sitzung, auch bei Browser-Wiederherstellung.
Details und defensive Prüftabelle:
[Sitzungsdauer pro Verein](docs/architecture/staff-session-lifetime-review.md).

- [Repo-Karte für Entwicklungs-Lanes](docs/development/lane-map.md): Pakete, Einstiegspunkte, Tests und Arbeitsregeln.

Prerequisites: Node.js 24 and npm. Verify the checkout before local agent work with
`bash scripts/validate-repo-identity.sh` (forks may set `NENNBOX_EXPECTED_REPO`).
After updating the local stack naming scheme, discard its volumes once with `docker compose -f compose.dev.yaml down -v` and recreate them. Install dependencies with `npm ci`, then use the root commands `npm run lint`,
`npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, and
`npm run check:boundaries`. Translation catalogs are checked with
`npm run check:i18n` (also included in lint and CI); the shared format and gradual
migration are documented in [Internationalization](docs/architecture/i18n.md).

Package responsibilities, assembly dependencies and the unresolved core/contracts
deviation ([#293](https://github.com/vinzenzgeisler/nennbox/issues/293)) are documented
in [ADR 0002](docs/adr/0002-product-repository-clean-start-and-package-boundaries.md).
The current checker does not prove that the original core boundary is satisfied.

## Package artifacts (pre-release)

The initial product artifact set is versioned together at `0.1.0` and can be built as
local npm tarballs with `npm run release:pack`. The command builds each workspace,
restricts its pack contents to declared runtime outputs, and writes a manifest with
the exact public Git commit and SHA-256 for every tarball. It does not publish to an
npm registry. The private Cloud consumer must
pin and verify the full source commit before rebuilding this pack set. See the
[artifact contract](docs/release/artifact-contract.md).

Optional synthetic demo entries and readable sample PDFs can be seeded for local
review; see [Community demo data](docs/development/community-demo.md).

For gated preview installations only: [inline Mailpit codes and links](docs/development/preview-mailbox.md).

Local development PostgreSQL is available through `docker compose -f compose.dev.yaml up -d` (Docker is optional; tests can use any PostgreSQL 16 instance). Run `npm run db:migrate` and `npm run db:seed`. Integration tests use `NENNBOX_TEST_DATABASE_URL`.

## License

NENNBOX is licensed under the [GNU Affero General Public License v3.0](LICENSE)
(`AGPL-3.0-only`). In practice: you may use, host and modify it free of charge,
including for your own events. If you run a modified version as a network service,
you must offer its users the corresponding source code under the same license.
Contributions are accepted under the same license with a DCO sign-off
([CONTRIBUTING.md](CONTRIBUTING.md#lizenz-und-herkunftsnachweis-dco)). The NENNBOX
brand is not covered by the software license, see [TRADEMARKS.md](TRADEMARKS.md).
This is a project statement, not legal advice; see
[ADR 0008](docs/adr/0008-license-and-contribution-model.md).

## Konfiguration

Alle Einstellungen sind Umgebungsvariablen von API und Worker. Die vollständige
Liste mit Standardwerten, Pflichtangaben und Abhängigkeiten steht in der
[Konfigurationsreferenz](docs/self-hosting/configuration.md); sie deckt jede Variable
aus `packages/api/src/config.ts` und dem Worker ab. Mindestens nötig sind
`DEPLOYMENT_MODE=community`, `DATABASE_URL`, `COMMUNITY_ORGANIZATION_SLUG`,
`COMMUNITY_ORGANIZATION_NAME`, `COMMUNITY_ORGANIZATION_TIMEZONE` und
`COMMUNITY_ORGANIZATION_LOCALE`; `PORT` ist standardmäßig 3000.
Der lokale Stack setzt alles selbst.

### Hilfe

In der Community gibt es keinen NENNBOX-Support. Das Profilmenü bietet auf Desktop
und Handy Hilfe über Dokumentation, GitHub-Fehlermeldungen, Repository und Releases.
Die Ziele sind [konfigurierbar](docs/self-hosting/configuration.md#hilfe-über-github-kein-support-in-community).
Das Supportformular ist ausschließlich in der Cloud verfügbar; eine eventuell
gesetzte `SUPPORT_EMAIL` aktiviert in Community keinen Support.

### Mail

Ohne `MAIL_PROVIDER=smtp` ist der Mailversand aus. **Produktiv** nutzt man einen
externen SMTP-Anbieter, zum Beispiel das vorhandene Vereinspostfach oder Brevo:
`MAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM`,
bei Bedarf `SMTP_USER` und `SMTP_PASSWORD` (nur zusammen) sowie
`CANONICAL_BASE_URL` (HTTPS, außerhalb von localhost Pflicht). **Mailpit** ist nur
für die Entwicklung gedacht: Der Compose-Stack stellt es auf `127.0.0.1:1025`
(SMTP) und `http://127.0.0.1:8025` (Oberfläche) bereit und verschickt nichts. Ein
eigener Mailserver ist nicht vorgesehen. Absender und Antwortadresse je Verein
(`mail_from`, optional `mail_reply_to`) werden in den Organisationseinstellungen
validiert und gesetzt. Der Worker nutzt 30 Sekunden SMTP-Timeout und
`MAIL_OUTBOX_LEASE_MS` (Standard 300000, muss über 90000 liegen). Die Zustellung ist
„mindestens einmal“: Stürzt der Worker ab, nachdem der Server die Mail angenommen
hat, aber bevor der Erfolg gespeichert ist, kann sie doppelt versendet werden.

### NENNBOX jetzt lokal nutzen (Community, lokaler Stack)

Für diesen Quellcode-Teststack gibt es eine [lokale Anleitung](docs/self-hosting/local-stack.md) mit Backup/Restore und Upgrade. Für den Serverbetrieb mit fertigen Images und HTTPS verwende den [Docker-Quickstart](docs/self-hosting/quickstart.md); alle Umgebungsvariablen stehen in der [Konfigurationsreferenz](docs/self-hosting/configuration.md).

**Voraussetzungen:** Git, **Node.js 24**, **npm 11** (siehe `packageManager`),
**Docker mit Compose v2** und eine Bash-Umgebung (Linux, macOS oder WSL2).
Docker muss laufen und für deinen Benutzer erreichbar sein. Internetzugang wird
beim ersten Start zum Laden der npm-Pakete und Container-Images benötigt.
Ein Cloud-Konto, kostenpflichtiger Dienst oder externer Mailserver ist für diesen
lokalen Test nicht erforderlich (Mails landen in Mailpit).

```bash
git clone https://github.com/vinzenzgeisler/nennbox.git
cd nennbox
git switch main
git pull --ff-only
bash scripts/community-up.sh
```

Der erste Start dauert einige Minuten. Das Skript installiert die Abhängigkeiten,
baut die Pakete, startet PostgreSQL und Mailpit in Docker sowie API,
Worker und Web-App auf dem Host. Es migriert die Datenbank und legt genau eine
Community-Organisation an. Separate `npm ci`-, Migrations- oder Seed-Aufrufe sind
für diesen Startweg **nicht nötig**. Insbesondere ist `db:seed` kein Seed für
diesen Stack: Es verwendet einen anderen Organisations-Slug.

| Oberfläche / Dienst     | Lokale Adresse / Port          |
| ----------------------- | ------------------------------ |
| Admin-App               | <http://127.0.0.1:5173/app>    |
| Test-E-Mails in Mailpit | <http://127.0.0.1:8025>        |
| API-Gesundheitsprüfung  | <http://127.0.0.1:3000/health> |
| PostgreSQL              | `127.0.0.1:5433`               |
| Mailpit SMTP            | `127.0.0.1:1025`               |

Diese Ports müssen frei sein. Verwende im Browser **`127.0.0.1` wie angegeben**,
nicht `localhost` oder die LAN-IP; die Anmelde-Herkunft (`CANONICAL_BASE_URL`) ist darauf eingestellt.

1. Öffne den am Ende der Startausgabe genannten **Ersteinrichtungs-Link**
   (`http://127.0.0.1:5173/setup#token=…`). Er gilt nur, solange es noch keinen
   Administrator gibt.
2. Gib deine E-Mail-Adresse ein (das Skript nennt `admin@nennbox.local` als
   Vorgabe, jede Adresse funktioniert) und den sechsstelligen Code, den du in
   **Mailpit** findest. Danach meldest du dich immer so an: Adresse, Code aus der
   E-Mail, fertig. Ein Passwort gibt es nicht.
3. Eine frische Installation enthält noch keine Veranstaltung. Öffne in der Admin-App
   **Veranstaltung einrichten**, trage Name, Zeitraum, mindestens eine Klasse und
   Startgeld ein, ergänze bei Bedarf Teilnahmebedingungen und wähle **Speichern und
   Nennung öffnen**. Die App zeigt anschließend den öffentlichen Nennungslink.
   Ein gespeicherter Entwurf kann später über **Einrichten** fortgesetzt werden;
   zusätzliche Formularfelder findest du unter **Einstellungen**.
4. Teilnehmende öffnen anschließend
   `http://127.0.0.1:5173/events/<veranstaltungs-slug>/register`.
   Die Bestätigungs-E-Mail erscheint in **Mailpit**, nicht im echten Postfach.
   Nach der Bestätigung lässt sich die Nennung in der Admin-App prüfen und zulassen.

Optional kannst du **vor dem allerersten Start** deine Admin-E-Mail setzen:

```bash
COMMUNITY_ADMIN_EMAIL=du@example.org bash scripts/community-up.sh
```

**Stoppen und fortsetzen:** Ctrl+C im Startterminal beendet App/API/Worker und die
Compose-Dienste. Erneut `bash scripts/community-up.sh` startet mit den vorhandenen
Daten. Schlüssel, Einrichtungs-Token und Uploads liegen im ignorierten
Verzeichnis `.community-local/`; die Datenbank in einem Docker-Volume.
Beides bleibt beim normalen Stoppen erhalten. Den Ersteinrichtungs-Link zeigt
`node scripts/community-config.mjs --setup-token` (nur das Token) bei Bedarf erneut;
er wird wirkungslos, sobald der erste Administrator angelegt ist.

**Stand:** Der Stack ist eine lokale Entwicklungs- und Evaluierungsumgebung (HTTP,
Mailpit), kein abgesichertes öffentliches Hosting. Nennung, E-Mail-Bestätigung,
Bild-Upload, Nennungsunterlagen samt Prüfung, Zahlungserfassung, Rückzahlung und
CSV-Export sind in der Admin-Oberfläche verfügbar. Details und noch nicht verfügbare
Aktionen stehen im [lokalen Leitfaden](docs/getting-started/community-local.md)
und im [Community-Issue #250](https://github.com/vinzenzgeisler/nennbox/issues/250).

Public registration is rate-limited through PostgreSQL so multiple API processes
share the same budgets. Defaults are 60 requests/minute per client and organization
and 8 requests/minute per client, organization, and event. Configure global
defaults with `PUBLIC_REGISTRATION_ORG_LIMIT`, `PUBLIC_REGISTRATION_EVENT_LIMIT`,
and `PUBLIC_REGISTRATION_WINDOW_SECONDS`. Authorized organization/event managers
can set audited tenant-scoped overrides via the management API; event values take
precedence over organization overrides, which take precedence over these defaults.
See the [override management contract](docs/architecture/public-registration.md#rate-limit-overrides).
Direct connection addresses are used by
default; configure `TRUSTED_PROXIES` with a comma-separated list of proxy IPs/CIDRs
only when the API is reachable exclusively through those proxies and they append
the actual upstream address to `X-Forwarded-For`. Other client-supplied address
headers are ignored. See the [public registration security notes](docs/architecture/public-registration.md).

To enable Community online payment (embedded Stripe Checkout), set `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and `STRIPE_WEBHOOK_SECRET` (all three, plus `CANONICAL_BASE_URL`) in the environment of API and worker, or point `<NAME>_FILE` at root-readable secret files (Docker/systemd secrets). None of them is stored in the database; a partial or empty setup is a configuration error. Create a webhook endpoint at `/webhooks/stripe` with API version `2026-08-26.dahlia` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`; the adapter verifies Stripe signatures before applying payment events. The worker retries unfinished automatic refunds after `PAYMENT_REFUND_RETRY_AFTER_MS` (default 600000, at least 60000). Step by step (keys, webhook events, test mode, payment methods, content security policy): [docs/self-hosting/stripe-payments.md](docs/self-hosting/stripe-payments.md). Cloud account selection/Connect remains an adapter behind the same Core port and is not part of this Community implementation; the port contract, the checkout lifecycle, the refund rule and the Connect interface are described in [docs/architecture/payments.md](docs/architecture/payments.md).

### Anmeldung

Community meldet mit eingebauten E-Mail-Codes an (ADR 0006); ein Passwort und einen externen Identity-Dienst braucht es nicht. Dafür setzt man `STAFF_EMAIL_CODE_ENABLED=true`, `STAFF_EMAIL_CODE_KEY` (64 Hex-Zeichen, für API und Worker gleich, im Worker zusätzlich `STAFF_EMAIL_CODE_WORKER_ENABLED=true`), SMTP und eine `CANONICAL_BASE_URL`, die HTTPS ist (HTTP nur auf einem Loopback-Host). Der erste Administrator öffnet `/setup` mit dem einmaligen `SETUP_TOKEN` (die API schreibt es beim Start ins Log, wenn es nicht gesetzt ist) und bestätigt seine Adresse mit einem Mail-Code; `/setup` wirkt nur, solange es noch keine Mitgliedschaft gibt. Weitere Personen lädt der Administrator unter **Einstellungen › Team** ein (dafür `TEAM_INVITATION_TOKEN_KEY`).

**Optional/Legacy:** Ein externer OIDC-Anbieter bleibt als Altweg möglich: `OIDC_PROVIDER=oidc`, `OIDC_ISSUER_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID`, `OIDC_REDIRECT_URI` und genau ein Admin-Selektor, `OIDC_BOOTSTRAP_SUBJECT` oder `OIDC_BOOTSTRAP_EMAIL`. Die API prüft Bearer-Tokens gegen Discovery/JWKS und vergibt Rechte nur aus der Mitgliedschaft in der Datenbank; Rollen- und Gruppen-Claims des Anbieters werden ignoriert. Keycloak wird nicht mehr mitgeliefert. Ohne `OIDC_PROVIDER` bleibt OIDC aus (`/auth/config` gibt nur die öffentlichen Web-Client-Einstellungen aus).

Die zentrale Formular-Konfiguration und die Änderungsrechte im Fahrerportal sind
in [Formular-Konfiguration](docs/architecture/form-configuration.md) beschrieben.
Das öffentliche Nennformular verwendet nummernfreie Schritte, feste Handy-Aktionen
und Fehler direkt am Feld mit kurzem Status statt dauerhaftem Fehlerkasten;
siehe [Öffentliches Nennformular](docs/architecture/registration-form-redesign.md).

Die Ersteinrichtung erfolgt am Computer. Auf dem Handy zeigt die Verwaltung bei
noch fehlender Veranstaltung einen Hinweis mit App-Link; Administratoren können
sich diesen Link an die eigene verifizierte E-Mail-Adresse senden.
