# Doku-Website (`docs-site/`)

Die öffentliche Dokumentation (geplant: `docs.nennbox.com`) ist ein eigenständiges
[Astro-Starlight](https://starlight.astro.build)-Projekt im Ordner `docs-site/`
([#463](https://github.com/vinzenzgeisler/nennbox/issues/463)). Sie hat ein
**eigenes** `package.json` und Lockfile und ist **nicht** Teil der Root-Workspaces;
Root-Lint, Prettier und Release ignorieren sie.

## Lokal arbeiten

```bash
cd docs-site
npm ci
npm run dev        # http://127.0.0.1:4321
npm run build      # statischer Build nach dist/ inkl. Pagefind-Suche
npm run check:links  # prüft interne Links und Anker in dist/
```

## Aufbau

- `src/content/docs/` – Seiten (Markdown/MDX). Deutsch liegt im Wurzelverzeichnis,
  Englisch unter `en/`. Fehlende Übersetzungen zeigt Starlight auf Deutsch an.
- `astro.config.mjs` – Sidebar, Sprachen, Titel. Die Sidebar-Gruppen sind
  `autogenerate` je Ordner; die Reihenfolge steuert `sidebar.order` im Frontmatter.
- `src/styles/nennbox.css` – Marken-Tokens (Quelle: `packages/ui/src/app-tokens.css`).
  Keine Webfonts oder Assets von Dritten.
- `src/assets/signet-*.svg` – Logo (hell/dunkel) aus `packages/ui/src/brand/signet.svg`.

## Schreibregeln

- Kurz und klar; Fakten nur aus Repository, Code oder `docs/` belegen.
- Keine unbelegten Zusagen (z. B. „rechtlich geprüft“, Zertifizierungen, Garantien).
- Community-Hinweis beibehalten: **kein Support, Hilfe über GitHub Issues**.
- Unfertige Seiten kennzeichnen: `sidebar.badge: In Arbeit` und einen
  `:::caution[In Arbeit]`-Hinweis mit Gliederung.
- Neue Sprachen (CS, PL): Locale in `astro.config.mjs` ergänzen und Ordner `cs/`, `pl/` anlegen.

## CI und Deploy

`.github/workflows/docs-site.yml` baut und prüft Links bei Pull Requests, die
`docs-site/**` ändern. Der Vercel-Deploy läuft nur bei Push auf `main` **und** wenn
die Repository-Variable `DOCS_DEPLOY_ENABLED=true` gesetzt ist. Er verwendet die
Secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` und `DOCS_VERCEL_PROJECT_ID`, die der Owner
anlegt; sie stehen nicht im Repository. Die Domain `docs.nennbox.com` (DNS und
Vercel-Zuordnung) setzt der Owner.
