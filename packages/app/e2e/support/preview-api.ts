import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

/** A second API against the isolated stack, never reconfigure the normal server. */
export async function startPreviewApi() {
  const socket = createServer();
  await new Promise<void>((done) => socket.listen(0, '127.0.0.1', done));
  const address = socket.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const port = address.port;
  await new Promise<void>((done) => socket.close(() => done()));
  // Restore-smoke starts API/worker in a child shell. Share both persisted keys
  // with that stack; a different/missing invitation key disables participant mail.
  const env = globalThis.process.env;
  const persisted =
    env.STAFF_EMAIL_CODE_KEY && env.TEAM_INVITATION_TOKEN_KEY
      ? undefined
      : (JSON.parse(
          readFileSync(resolve('.community-local/config.json'), 'utf8'),
        ) as {
          staffEmailCodeKey: string;
          invitationTokenKey: string;
        });
  const process = spawn(
    globalThis.process.execPath,
    [resolve('packages/api/dist/server.js')],
    {
      env: {
        ...globalThis.process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        STAFF_EMAIL_CODE_ENABLED: 'true',
        STAFF_EMAIL_CODE_KEY:
          env.STAFF_EMAIL_CODE_KEY ?? persisted!.staffEmailCodeKey,
        TEAM_INVITATION_TOKEN_KEY:
          env.TEAM_INVITATION_TOKEN_KEY ?? persisted!.invitationTokenKey,
        NENNBOX_STAGE: 'preview',
        NENNBOX_PREVIEW_MAILBOX_URL:
          globalThis.process.env.NENNBOX_MAILPIT_URL ?? 'http://127.0.0.1:8025',
      },
      stdio: 'ignore', // No mail contents in test logs either.
    },
  );
  const origin = 'http://127.0.0.1:' + port;
  try {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (process.exitCode !== null) throw new Error('Preview test API exited');
      const response = await fetch(origin + '/health').catch(() => null);
      if (response?.ok) {
        const config = await (await fetch(origin + '/auth/config')).json();
        if (!config.session || !config.previewMailbox)
          throw new Error(
            'Preview test API requires session authentication and mailbox',
          );
        return { process, origin };
      }
      await new Promise((done) => setTimeout(done, 500));
    }
    throw new Error('Preview test API startup timed out');
  } catch (error) {
    await stopPreviewApi(process);
    throw error;
  }
}

export async function stopPreviewApi(process: ChildProcess) {
  if (process.exitCode !== null) return;
  await new Promise<void>((done) => {
    process.once('exit', () => {
      clearTimeout(timer);
      done();
    });
    const timer = setTimeout(() => process.kill('SIGKILL'), 5000);
    process.kill('SIGTERM');
  });
}

export async function routePreviewApi(page: Page, origin: string) {
  await page.route(
    /\/(auth\/(config|email-code\/(request|redeem)|identity)|public\/(preview-mailbox|driver-portal\/request))(\?|$)/,
    async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({
        url: origin + url.pathname + url.search,
      });
      await route.fulfill({ response });
    },
  );
}
