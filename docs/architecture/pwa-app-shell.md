# Installierbare App und App-Hülle (PWA)

Verwaltung und Teilnehmerseiten laufen im Scope `/`; es gibt ein Manifest
(`packages/app/public/manifest.webmanifest`, `start_url` `/app`) und einen kleinen,
handgeschriebenen Service Worker (`packages/app/public/sw.js`). Kein PWA-Plugin.

## Was gecacht wird

- Nur **App-Hülle**: fingerprintete Build-Dateien unter `/assets/*`, Icons unter
  `/icons/*` und `/offline.html`. Cache-Name `nennbox-shell-<Build>`; beim Aktivieren
  löscht der Worker alle älteren `nennbox-shell-*`-Caches.
- Die Build-Version setzt `packages/app/vite.config.ts` als Hash über die
  Dateinamen des Builds in `dist/sw.js` ein. Neue Bundles ändern `sw.js`, der Browser
  installiert den neuen Worker und die App bietet „Neu laden“ an (`SKIP_WAITING` erst
  nach Tippen, danach einmaliges Neuladen). Kein Auto-Wechsel mitten in der Arbeit.

## Datenschutzgrenzen

- **Nie** gecacht: alles außer `GET`, Pfade der API (`/admin`, `/public`, `/runtime`,
  `/auth`, `/webhooks`, `/health`), Dokumente und Exporte, URLs mit Query, Anfragen mit
  `Authorization` oder `Range`, fremde Ursprünge und Antworten mit `no-store`,
  `private`, `Vary: Cookie/Authorization` oder `Set-Cookie`.
- Navigationen sind network-first und werden **nie** gespeichert; nur bei fehlender
  Verbindung erscheint `/offline.html`. Dadurch gibt es keine veralteten Seiten und
  keine personenbezogenen Daten im Cache.
- Registrierung nur im Produktionsbuild und in sicherem Kontext (HTTPS/localhost),
  `src/pwa/serviceWorker.ts`. Der Installationshinweis (`src/pwa/PwaPrompts.tsx`) erscheint nur auf dem
  Handy im Verwaltungsbereich, ist ablehnbar und merkt sich das 90 Tage.

Tests: `packages/app/src/pwa/*.test.ts` (Cache-Entscheidung, Manifest, Offline-Seite,
Registrierung). Icons entstehen reproduzierbar mit `node scripts/generate-pwa-icons.mjs`
aus `packages/ui/src/brand/app-icon.svg`.
