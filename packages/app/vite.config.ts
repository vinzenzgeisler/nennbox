import { offlinePage, writeOfflinePage } from './offlinePage.js';
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
// Local development only: the browser talks same-origin and Vite forwards API routes.
const apiTarget = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
// The OIDC callback must be served by the SPA, not forwarded to the API.
const apiRoutes = [
  '/runtime',
  '/auth/config',
  '/auth/email-code',
  '/auth/identity',
  '/auth/logout',
  '/auth/passkeys',
  '/auth/password',
  '/auth/profile',
  '/auth/step-up',
  '/auth/setup',
  '/auth/session',
  '/auth/invitations/redeem',
  '/admin',
  '/public',
  '/health',
];

/**
 * Stamps the service worker with the build: the version is a hash over the fingerprinted
 * asset names and the offline page, so every deploy with new bundles changes sw.js
 * (the browser then offers the update) and an unchanged build keeps its caches.
 */
function serviceWorkerVersion(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  const names: string[] = [];
  return {
    name: 'nennbox-service-worker-version',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
      root = config.root;
    },
    generateBundle(_options, bundle) {
      names.push(...Object.keys(bundle));
    },
    async writeBundle() {
      const dist = join(root, outDir);
      await writeOfflinePage(join(dist, 'offline.html'));
      const file = join(dist, 'sw.js');
      const source = await readFile(file, 'utf8').catch(() => null);
      if (source === null) return;
      const hash = createHash('sha256').update(names.sort().join('\n'));
      hash.update(await readFile(join(dist, 'offline.html')));
      await writeFile(
        file,
        source.replaceAll('__NENNBOX_BUILD__', hash.digest('hex').slice(0, 12)),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), offlinePage(), serviceWorkerVersion()],
  server: {
    proxy: Object.fromEntries(
      apiRoutes.map((route) => [
        route,
        { target: apiTarget, changeOrigin: false },
      ]),
    ),
  },
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
