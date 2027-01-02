# Mitwirken an NENNBOX

Dieses Dokument beschreibt die Arbeitsweise im Repository und die Regeln für Beiträge.

## Lizenz und Herkunftsnachweis (DCO)

NENNBOX steht unter der [GNU Affero General Public License v3.0](LICENSE)
(`AGPL-3.0-only`). Mit deinem Beitrag stimmst du zu, dass er unter dieser Lizenz
steht. Die Marke NENNBOX ist davon getrennt, siehe [TRADEMARKS.md](TRADEMARKS.md).
Hintergrund: [ADR 0008](docs/adr/0008-license-and-contribution-model.md). Keine
Rechtsberatung.

Wir verwenden das [Developer Certificate of Origin](https://developercertificate.org/)
(DCO) statt eines CLA. In Alltagssprache: Mit deiner Unterschrift unter dem Commit
versicherst du, dass du den Code selbst geschrieben hast oder ihn unter einer
passenden Open-Source-Lizenz weitergeben darfst, und dass du ihn öffentlich unter
der Projektlizenz einreichen darfst. Die Urheberrechte bleiben bei dir.

Jeder Commit eines Pull Requests braucht eine Zeile
`Signed-off-by: Vorname Nachname <mail@example.org>` mit deinem echten Namen.
Git setzt sie automatisch:

```bash
git commit -s -m "fix: kurze Beschreibung"
# vergessen? letzten Commit nachsignieren:
git commit --amend -s --no-edit
# mehrere Commits des Branches nachsignieren:
git rebase --signoff origin/main
```

Die CI-Prüfung `dco` schlägt fehl, wenn ein neuer Commit der Signatur fehlt
(Bots wie Dependabot sind ausgenommen). Neue Abhängigkeiten müssen zur Lizenz-Allow-Liste
in [`scripts/license-policy.json`](scripts/license-policy.json) passen; der Job
`licenses` prüft das (`npm run check:licenses`). Quelltext-Dateien brauchen keinen
Lizenz-Header.

## Entwickeln

- Voraussetzungen und Befehle stehen im [README](README.md#development).
  Abhängigkeiten mit `npm ci` installieren.
- Arbeite auf einem Branch (`feat/…`, `fix/…`, `docs/…`) und öffne einen Pull Request
  gegen `main`. Verweise auf das Issue (`Refs #…`, `Closes #…`).
- Der Pre-push-Hook führt Format, Lint, Typecheck, Paketgrenzen und Tests aus.
  Er wird nicht mit `--no-verify` umgangen. Die CI bestätigt nur noch.
- Die Paketgrenzen aus [ADR 0002](docs/adr/0002-product-repository-clean-start-and-package-boundaries.md)
  werden nicht aufgeweicht.

## Dokumentation und Changelog

**Jeder Pull Request pflegt den Abschnitt „Unreleased“ in
[CHANGELOG.md](CHANGELOG.md).** Die Pull-Request-Vorlage erinnert daran.

- Ein Eintrag pro Änderung, in Nutzersprache (was ändert sich für Vereine und
  Teilnehmende, nicht welche Datei), mit PR-Nummer.
- Einordnung nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/):
  **Added**, **Changed**, **Fixed**, **Removed**, **Security**.
- Rein interne Änderungen (Refactoring, Tests, CI) brauchen keinen Eintrag; sag das in der PR-Beschreibung.
- Beim Release wird „Unreleased“ unter einer SemVer-Version mit Datum abgelegt.

Ändert ein PR Verhalten, Einrichtung oder Konfiguration, aktualisiert er im selben
PR auch README und `docs/`. Jede Umgebungsvariable in `packages/api/src/config.ts`
(und im Worker) muss dokumentiert sein; siehe
[Konfigurationsreferenz](docs/self-hosting/configuration.md). Relative
Markdown-Links prüft der CI-Job `docs` (`python3 scripts/check_relative_markdown_links.py`).
