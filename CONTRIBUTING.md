# Mitwirken an NENNBOX

Dieses Dokument beschreibt die Arbeitsweise im Repository. Die Lizenz- und
Beitragsregeln für externe Mitwirkende sind noch offen
([#68](https://github.com/vinzenzgeisler/nennbox/issues/68)).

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
