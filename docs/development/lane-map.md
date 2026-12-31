# Repo-Karte für Entwicklungs-Lanes

Alle relativen Pfade und Befehle beziehen sich auf die Worktree-Wurzel.
Grundlagen: [Mitwirken](../../CONTRIBUTING.md),
[Paketgrenzen](../adr/0002-product-repository-clean-start-and-package-boundaries.md)
und [Architekturkarte](../architecture/repository-module-map.md).

## Pakete und Einstiegspunkte

| Pfad | Aufgabe |
| --- | --- |
| `packages/core/src/` | Fachregeln, Anwendungsfälle und Provider-Ports. |
| `packages/contracts/src/` | Gemeinsame öffentliche Verträge und Validierung. |
| `packages/adapter-postgres/src/` | PostgreSQL-Persistenz; Migrationen in `packages/adapter-postgres/migrations/`. |
| `packages/api/src/` | HTTP-Anwendung, Kontext und Zusammensetzung; Endpunkte in `packages/api/src/routes/`. |
| `packages/worker/src/` | Hintergrundaufgaben, Mail, Bereinigung und Wiederholungen. |
| `packages/app/src/` | React-Web-App; Fachoberflächen in `packages/app/src/features/`, Einstieg und Routenauswahl in `packages/app/src/App.tsx`. |
| `packages/ui/src/` | Gemeinsame Design-Library, Komponenten und Tokens; öffentliche Exporte in `packages/ui/src/index.ts`. |
| `packages/artifacts/` | Gemeinsame Dokument-/PDF-Erzeugung. |
| `packages/adapter-local-storage/`, `packages/adapter-s3/`, `packages/adapter-oidc/`, `packages/adapter-smtp/`, `packages/adapter-stripe/` | Provider-Anbindungen für Speicherung, Identität, Mail und Zahlung. |

- Fahrzeugfotos: `ImageLightbox` aus `packages/ui` nutzt native modale Dialoge (Top-Layer, Fokusfalle, Escape, Fokus zurück). Klick auf den Hintergrund oder × schließt; Browser-Pinch-Zoom bleibt unverändert. Beschriftung ist der Fahrzeugname, Bedienlabels unterstützen DE/EN. Teilnehmerfotos stammen ausschließlich aus der bestehenden gruppengebundenen Portalprojektion.
- UI-Katalog: `packages/app/src/ComponentGallery.tsx` und
  `packages/app/src/features/gallery/`; die App zeigt ihn unter `/components`.
- Browser-Specs: `packages/app/e2e/`; Konfiguration:
  `packages/app/playwright.config.ts`. `*.destructive.spec.ts` laufen im
  nachgelagerten seriellen Projekt, nicht parallel zu den Shared-Data-Specs.
- Werkzeuge: `scripts/`, insbesondere `scripts/db-migrate.ts`,
  `scripts/db-seed.ts`, `scripts/community-up.sh` und `scripts/css-ratchet.mjs`.
- Skriptdefinitionen: `package.json`; CI: `.github/workflows/ci.yml`.

## Tests und Gates

Nach `npm ci`, jeweils im eigenen Worktree:

```bash
# Unit-/Quelltests gezielt; ohne Filter führt npm test die gesamte Vitest-Suite aus.
npm test -- packages/core
npm test -- packages/app/src/ComponentGallery.test.tsx

# Weitere lokale Gates
npm run format:check
npm run lint
npm run typecheck
npm run check:boundaries
npm run build
npm run check:css-ratchet
python3 scripts/check_relative_markdown_links.py
```

Integrationstests benötigen PostgreSQL 16 und `NENNBOX_TEST_DATABASE_URL`;
Migrationen verwenden `DATABASE_URL` und `npm run db:migrate`. Die CI führt
Integrationstests separat aus; ohne Datenbank ist ein grüner Unit-Lauf kein
Integrationsnachweis.

**Nur auf dem eingerichteten Entwicklungs-Host, nicht im Repository versioniert:**
Die folgenden vorhandenen Helfer werden aus der Worktree-Wurzel aufgerufen.
Sie sind keine Voraussetzung für fremde Checkouts.

```bash
# Eigener temporärer PostgreSQL-Container, Typprüfung, Migrationen und Integrationstests
bash ~/Developer/msc/tools/integration-test.sh

# Isolierter Stack; Dateifilter wird an Playwright weitergegeben
bash ~/Developer/msc/tools/isolated-smoke.sh participant-area.spec.ts
```

Der Integrationshelfer sucht derzeit unter `packages/`; die CI berücksichtigt
zusätzlich Integrationstests unter `scripts/`. Der Browserhelfer nimmt
Playwright-Argumente entgegen; nicht ungefiltert neben anderen Lanes starten.

Der lokal installierte, **nicht versionierte Pre-push-Hook** prüft Format, Lint,
Typecheck, Paketgrenzen und Vitest. Nicht mit `--no-verify` umgehen.
Die CI prüft zusätzlich unter anderem Build, Paketartefakte, Dokumentation,
Integration und Docker-Smoke; maßgeblich sind Workflow und
[CI-Abdeckung](../architecture/ci-coverage.md). Ein grüner Pre-push ersetzt diese
Checks nicht.

## Design-Library statt Seiten-Sonderlösungen

- Vorhandene Bausteine aus `packages/ui/src/` und dem Katalog wiederverwenden.
  Gemeinsame UI gehört in die Library, App-CSS bleibt Seitenlayout.
- Tokens liegen unter anderem in `packages/ui/src/tokens.css` und
  `packages/ui/src/app-tokens.css`. Keine neuen rohen Farben, Pixelwerte oder
  Lint-Ausnahmen als Umgehung hinzufügen.
- Der [CSS-Ratchet](css-ratchet.md) läuft in `npm run lint`. Keine seiner
  Gesamtmetriken darf wachsen; eine sinkende Metrik verrechnet keine steigende.
- `scripts/css-ratchet.baseline.json` nicht anheben. Nach tatsächlichem Abbau
  mit `npm run check:css-ratchet -- --update` im selben PR senken; vorher
  `git fetch origin main`, da Erhöhungen auch gegen `origin/main` geprüft werden.

## Häufige Fallen auf dem Entwicklungs-Host

- Worktrees gehören nach `~/Developer/msc/wt/`, niemals unter `/tmp`. Den
  Haupt-Checkout `~/Developer/msc/nennbox/` nicht für Lane-Änderungen anfassen.
- Keine Symlinks auf fremde Quellen, Abhängigkeiten oder Build-Ausgaben;
  `npm ci` im eigenen Worktree ausführen.
- Sperrdateien nicht zur vermeintlichen Freigabe löschen. Der lokale
  Browserhelfer serialisiert Stacks per `flock` über
  `/tmp/nennbox-isolated-smoke.lock`. Vorhandene `smoke-busy-*`-Marker anderer
  Lanes respektieren; sie sind keine versionierte Repo-Konvention. Im Zweifel
  mit der besitzenden Lane abstimmen statt einen zweiten Stack zu erzwingen.
- Baselines und Ausnahme-Dateien sind Gates, keine Reparatur für neue Verstöße.
  Nur Dokumentation ändern heißt: keine beiläufigen Code-/Fixture-Anpassungen.
