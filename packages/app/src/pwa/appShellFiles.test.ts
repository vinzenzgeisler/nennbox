import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const publicDir = join(import.meta.dirname, '../../public');
const read = (name: string) => readFileSync(join(publicDir, name), 'utf8');
const tokens = readFileSync(
  join(import.meta.dirname, '../../../ui/src/tokens.css'),
  'utf8',
);
const mobileTokens = readFileSync(
  join(import.meta.dirname, '../../../ui/src/mobile-shell/mobile-tokens.css'),
  'utf8',
);

function pngSize(file: string) {
  const data = readFileSync(join(publicDir, file));
  expect(data.subarray(1, 4).toString()).toBe('PNG');
  return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
}

describe('web app manifest', () => {
  const manifest = JSON.parse(read('manifest.webmanifest')) as {
    id: string;
    name: string;
    short_name: string;
    display: string;
    start_url: string;
    scope: string;
    background_color: string;
    theme_color: string;
    icons: { src: string; sizes: string; type: string; purpose: string }[];
  };

  it('is installable in the admin scope', () => {
    expect(manifest.name).toBe('NENNBOX');
    expect(manifest.short_name).toBe('NENNBOX');
    expect(manifest.display).toBe('standalone');
    expect(manifest.scope).toBe('/');
    expect(manifest.start_url.startsWith('/app')).toBe(true);
    expect(manifest.id).toBe('/app');
  });

  it('takes its colors from the design tokens', () => {
    expect(tokens).toContain(`--color-ivory: ${manifest.background_color}`);
    expect(mobileTokens).toContain(`--m-bg-grouped: ${manifest.theme_color}`);
  });

  it('lists existing icons of the declared size, including a maskable one', () => {
    const purposes = manifest.icons.map((icon) => icon.purpose);
    expect(purposes).toContain('maskable');
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(['192x192', '512x512']),
    );
    for (const icon of manifest.icons) {
      expect(existsSync(join(publicDir, icon.src))).toBe(true);
      expect(icon.type).toBe('image/png');
      expect(pngSize(icon.src)).toBe(icon.sizes);
    }
    expect(pngSize('icons/apple-touch-icon.png')).toBe('180x180');
  });

  it('is linked from index.html together with theme color and safe-area viewport', () => {
    const html = readFileSync(join(publicDir, '../index.html'), 'utf8');
    expect(html).toContain('href="/manifest.webmanifest"');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain(
      `name="theme-color" content="${manifest.theme_color}"`,
    );
    expect(html).toContain(
      'rel="apple-touch-icon" href="/icons/apple-touch-icon.png"',
    );
  });
});

describe('offline page', () => {
  it('says "Keine Verbindung", is self-contained and keeps personal data out', () => {
    const html = read('offline.html');
    expect(html).toContain('<h1>Keine Verbindung</h1>');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).toContain('href=""');
    expect(html).toContain('Verbindung erneut prüfen');
    expect(html).toContain('NENNBOX_OFFLINE_STYLE');
  });
});

interface FakeResponse {
  status: number;
  type: string;
  headers: { get: (name: string) => string | null };
}
const response = (headers: Record<string, string> = {}, init = {}) =>
  ({
    status: 200,
    type: 'basic',
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    ...init,
  }) as FakeResponse;

function loadWorker() {
  const listeners: Record<string, (event: unknown) => void> = {};
  const deleted: string[] = [];
  const self = {
    location: { origin: 'https://nennbox.example' },
    clients: { claim: () => Promise.resolve() },
    skipWaiting: () => undefined,
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
  } as Record<string, unknown>;
  const caches = {
    keys: () =>
      Promise.resolve([
        'nennbox-shell-old',
        'nennbox-shell-TEST',
        'other-app-cache',
      ]),
    delete: (key: string) => {
      deleted.push(key);
      return Promise.resolve(true);
    },
  };
  vm.runInNewContext(read('sw.js').replaceAll('__NENNBOX_BUILD__', 'TEST'), {
    self,
    caches,
    URL,
    Request,
    Response,
  });
  const policy = self.nennboxCachePolicy as {
    shouldCacheRequest: (request: unknown, origin: string) => boolean;
    shouldStoreResponse: (response: FakeResponse) => boolean;
    CACHE_NAME: string;
  };
  return { listeners, deleted, policy };
}

const origin = 'https://nennbox.example';
const get = (
  path: string,
  method = 'GET',
  headers: Record<string, string> = {},
) => ({
  method,
  url: origin + path,
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
});

describe('service worker cache policy', () => {
  const { policy } = loadWorker();

  it('caches fingerprinted assets and icons only', () => {
    expect(
      policy.shouldCacheRequest(get('/assets/index-abc123.js'), origin),
    ).toBe(true);
    expect(policy.shouldCacheRequest(get('/icons/icon-192.png'), origin)).toBe(
      true,
    );
  });

  it.each([
    '/admin/entries',
    '/admin/events/1/documents/abc.pdf',
    '/admin/exports/entries.csv',
    '/public/events/x',
    '/runtime',
    '/auth/session',
    '/api/anything',
    '/health',
    '/assets/../admin/entries',
    '/assets/admin/exports/a.csv?token=1',
    '/app',
    '/offline.html',
    '/sw.js',
  ])('never caches %s', (path) => {
    expect(policy.shouldCacheRequest(get(path), origin)).toBe(false);
  });

  it('never caches non-GET, credentialed, range or cross-origin requests', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
      expect(
        policy.shouldCacheRequest(get('/assets/a.js', method), origin),
      ).toBe(false);
    }
    expect(
      policy.shouldCacheRequest(
        get('/assets/a.js', 'GET', { authorization: 'Bearer x' }),
        origin,
      ),
    ).toBe(false);
    expect(
      policy.shouldCacheRequest(
        get('/assets/a.js', 'GET', { range: 'bytes=0-1' }),
        origin,
      ),
    ).toBe(false);
    expect(
      policy.shouldCacheRequest(
        { ...get('/assets/a.js'), url: 'https://evil.example/assets/a.js' },
        origin,
      ),
    ).toBe(false);
  });

  it('stores only complete, shareable same-origin answers', () => {
    expect(policy.shouldStoreResponse(response())).toBe(true);
    expect(policy.shouldStoreResponse(response({}, { status: 404 }))).toBe(
      false,
    );
    expect(policy.shouldStoreResponse(response({}, { status: 206 }))).toBe(
      false,
    );
    expect(policy.shouldStoreResponse(response({}, { type: 'opaque' }))).toBe(
      false,
    );
    expect(
      policy.shouldStoreResponse(response({ 'cache-control': 'no-store' })),
    ).toBe(false);
    expect(
      policy.shouldStoreResponse(
        response({ 'cache-control': 'private, max-age=60' }),
      ),
    ).toBe(false);
    expect(policy.shouldStoreResponse(response({ vary: 'Cookie' }))).toBe(
      false,
    );
    expect(
      policy.shouldStoreResponse(response({ vary: 'Authorization' })),
    ).toBe(false);
    expect(policy.shouldStoreResponse(response({ 'set-cookie': 'a=b' }))).toBe(
      false,
    );
    expect(
      policy.shouldStoreResponse(
        response({ 'content-type': 'text/html; charset=utf-8' }),
      ),
    ).toBe(false);
  });

  it('names the cache after the build and deletes only older shell caches on activation', async () => {
    const worker = loadWorker();
    expect(worker.policy.CACHE_NAME).toBe('nennbox-shell-TEST');
    let done: Promise<unknown> = Promise.resolve();
    worker.listeners.activate?.({
      waitUntil: (promise: Promise<unknown>) => (done = promise),
    });
    await done;
    expect(worker.deleted).toEqual(['nennbox-shell-old']);
  });

  it('keeps the build placeholder out of source control semantics', () => {
    expect(read('sw.js')).toContain("const VERSION = '__NENNBOX_BUILD__'");
  });
});
