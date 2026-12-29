// Real production images, HTTPS, generated secrets and Mailpit: no mocked API.
import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exerciseBackupRestore } from './docker-backup-restore.mjs';

const docker = JSON.parse(process.env.NENNBOX_SMOKE_COMPOSE);
const link = execFileSync(
  docker[0],
  [
    ...docker.slice(1),
    'exec',
    '-T',
    'api',
    'node',
    'deploy/nennbox-cli.mjs',
    'setup-link',
  ],
  { encoding: 'utf8' },
).trim();
const token = new URL(link).hash;
const compose = (...args) =>
  execFileSync(docker[0], [...docker.slice(1), ...args], { encoding: 'utf8' });
const secretFingerprint = () =>
  compose(
    'exec',
    '-T',
    'api',
    'node',
    '-e',
    `
  const fs = require('node:fs'), crypto = require('node:crypto');
  const names = ['STAFF_EMAIL_CODE_KEY', 'TEAM_INVITATION_TOKEN_KEY', 'POSTGRES_PASSWORD'];
  const hash = crypto.createHash('sha256');
  for (const name of names) {
    const path = '/data/secrets/' + name;
    if ((fs.statSync(path).mode & 511) !== 384) process.exit(1);
    hash.update(fs.readFileSync(path));
  }
  process.stdout.write(hash.digest('hex'));
`,
  );
compose('exec', '-T', 'api', 'test', '-s', '/data/secrets/SETUP_TOKEN');
const originalSecrets = secretFingerprint();
const backupRoot = mkdtempSync(join(tmpdir(), 'nennbox-docker-backup-'));
const backup = join(backupRoot, 'backup');
const browser = await chromium.launch();
const context = await browser.newContext({
  baseURL: 'https://localhost:18443',
  ignoreHTTPSErrors: true,
  locale: 'de-DE',
});
const page = await context.newPage();
mkdirSync('test-results/docker', { recursive: true });
try {
  await page.goto('/setup');
  await expect(
    page.getByRole('heading', { name: 'Ersteinrichtung', exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () =>
        globalThis.document.documentElement.scrollWidth <=
        globalThis.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/docker/setup-mobile.png',
    fullPage: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Am Computer einrichten' }),
  ).toBeVisible();
  await expect(page.getByLabel('Einrichtungscode')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'First-time setup', exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: 'test-results/docker/setup-en.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Deutsch', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page
    .getByLabel('Einrichtungscode')
    .fill(new URLSearchParams(token.slice(1)).get('token'));
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByLabel('E-Mail-Adresse').fill('admin@example.org');
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  let code;
  await expect
    .poll(
      async () => {
        const list = await (
          await fetch('http://127.0.0.1:18025/api/v1/messages')
        ).json();
        for (const mail of list.messages ?? []) {
          const message = await (
            await fetch('http://127.0.0.1:18025/api/v1/message/' + mail.ID)
          ).json();
          code = message.Text?.match(/\b(\d{6})\b/)?.[1];
          if (code) return true;
        }
        return false;
      },
      { timeout: 90000 },
    )
    .toBe(true);
  await page.getByLabel('Sechsstelliger Code').fill(code);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByLabel('Name des Vereins').fill('Docker Testverein');
  await page.getByLabel('Anschrift').fill('Teststraße 1, 12345 Teststadt');
  await page
    .getByLabel('Link zum Impressum')
    .fill('https://example.org/impressum');
  await page
    .getByLabel('Link zur Datenschutzerklärung')
    .fill('https://example.org/datenschutz');
  await page.getByRole('button', { name: 'Speichern und weiter' }).click();
  await page
    .getByRole('button', { name: 'Testmail senden', exact: true })
    .click();
  await expect(
    page.getByText('Die Testmail ist unterwegs an admin@example.org.', {
      exact: false,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: 'test-results/docker/mail.png',
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'Weiter zur ersten Veranstaltung' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Bereit für deine Veranstaltung' }),
  ).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    'Mailversand erfolgreich getestet.',
  );
  await page
    .getByRole('button', { name: 'Veranstaltung einrichten', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Wie heißt eure Veranstaltung?' }),
  ).toBeVisible({ timeout: 30000 });
  await page.screenshot({
    path: 'test-results/docker/onboarding.png',
    fullPage: true,
  });
  const setupClosed = async () => {
    compose(
      'exec',
      '-T',
      'api',
      'test',
      '!',
      '-e',
      '/data/secrets/SETUP_TOKEN',
    );
    expect(
      (
        await context.request.post('/auth/setup', {
          headers: { Origin: 'https://localhost:18443' },
          data: {
            token: new URLSearchParams(token.slice(1)).get('token'),
            email: 'admin@example.org',
            code,
          },
        })
      ).status(),
    ).toBe(401);
    expect(
      (await (await context.request.get('/auth/config')).json()).setup,
    ).not.toBe(true);
  };
  await setupClosed();
  compose('restart', 'api', 'worker');
  compose('up', '-d', '--wait', '--wait-timeout', '180');
  expect(secretFingerprint()).toBe(originalSecrets);
  await setupClosed();
  const config = await (await context.request.get('/auth/config')).json();
  expect(config.setup).not.toBe(true);
  const club = await (await context.request.get('/admin/organization')).json();
  expect(JSON.stringify(club)).toContain('Docker Testverein');
  // Caddy ends TLS and forwards plain HTTP: the browser's https Origin must still
  // count as same-origin for the cookie-bound public routes (personal link, portal).
  const portalPost = (path, body) =>
    page.evaluate(
      async ([target, payload]) => {
        const response = await fetch(target, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return response.status;
      },
      [path, body],
    );
  expect(
    await portalPost('/public/driver-portal/request', {
      eventSlug: 'no-such-event',
      email: 'driver@example.org',
    }),
  ).toBe(200);
  expect(
    (
      await context.request.post('/public/driver-portal/request', {
        headers: { origin: 'https://evil.example' },
        data: { eventSlug: 'no-such-event', email: 'driver@example.org' },
      })
    ).status(),
  ).toBe(403);
  // Back up a quiesced production stack, destroy/restore the DB, and prove
  // that the club, administrator session, uploaded bytes and secrets survive.
  compose(
    'exec',
    '-T',
    'api',
    'node',
    '-e',
    "require('node:fs').writeFileSync('/data/uploads/smoke.txt', 'persistent upload')",
  );
  compose('stop', 'caddy', 'api', 'worker');
  await exerciseBackupRestore({
    docker,
    compose,
    context,
    secretFingerprint,
    originalSecrets,
    setupClosed,
    backup,
    setupToken: new URLSearchParams(token.slice(1)).get('token'),
  });
  console.log(
    'Docker first start, onboarding, backup/restore and secret persistence passed.',
  );
} catch (error) {
  await page.screenshot({
    path: 'test-results/docker/failure.png',
    fullPage: true,
  });
  throw error;
} finally {
  await browser.close();
  rmSync(backupRoot, { recursive: true, force: true });
}
