import { readFile, writeFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
const read = (file: string) => readFile(new URL(file, import.meta.url), 'utf8');
async function render(html: string) {
  return html.replace(
    '/* NENNBOX_OFFLINE_STYLE */',
    (await read('../ui/src/tokens.css')) +
      '\n' +
      (await read('../ui/src/empty-state/offline.css')),
  );
}
/** Called before service-worker hashing so style-only changes invalidate its cache too. */
export async function writeOfflinePage(path: string) {
  await writeFile(path, await render(await read('./public/offline.html')));
}
/** Development serves the same self-contained, library-styled page as production. */
export function offlinePage(): Plugin {
  return {
    name: 'nennbox-offline-page',
    configureServer(server) {
      server.middlewares.use('/offline.html', (_req, res, next) => {
        void read('./public/offline.html')
          .then(render)
          .then((html) => {
            res.setHeader('content-type', 'text/html; charset=utf-8');
            res.end(html);
          })
          .catch(next);
      });
    },
  };
}
