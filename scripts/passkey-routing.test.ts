import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { createServer } from 'vite';

const routes = [
  '/auth/passkeys',
  '/auth/passkeys/register/options',
  '/auth/passkeys/authenticate/verify',
  '/auth/passkeys/credential-id',
  '/auth/sessions',
  '/auth/sessions/session-id',
  '/auth/sessions/revoke-others',
];

it('routes passkey and device APIs to the API in the production Caddy config', () => {
  const config = readFileSync('deploy/Caddyfile', 'utf8');
  const matcher = config
    .split('\n')
    .find((line) => line.includes('@api path'))!;
  const patterns = matcher.trim().split(/\s+/).slice(2);
  for (const route of routes)
    expect(
      patterns.some((pattern) =>
        pattern.endsWith('*')
          ? route.startsWith(pattern.slice(0, -1))
          : pattern === route,
      ),
      route,
    ).toBe(true);
});

it('proxies passkeys and device APIs instead of returning SPA HTML in Vite', async () => {
  const received: string[] = [];
  const api = createHttpServer((request, response) => {
    received.push(request.url!);
    response.writeHead(204).end();
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const address = api.address();
  if (!address || typeof address === 'string') throw new Error('No API port');
  const previous = process.env.NENNBOX_API_URL;
  process.env.NENNBOX_API_URL = `http://127.0.0.1:${address.port}`;
  let app: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    app = await createServer({
      configFile: resolve('packages/app/vite.config.ts'),
      root: resolve('packages/app'),
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 0, open: false },
    });
    await app.listen();
    const port = (app.httpServer!.address() as { port: number }).port;
    for (const route of routes) {
      const response = await fetch(`http://127.0.0.1:${port}${route}`);
      expect(response.status, route).toBe(204);
    }
    expect(received).toEqual(routes);
  } finally {
    await app?.close();
    api.closeAllConnections();
    await new Promise<void>((done, reject) =>
      api.close((error) => (error ? reject(error) : done())),
    );
    if (previous === undefined) delete process.env.NENNBOX_API_URL;
    else process.env.NENNBOX_API_URL = previous;
  }
}, 20_000);
