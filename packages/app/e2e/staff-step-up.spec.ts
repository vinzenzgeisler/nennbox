import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { provisionPasskeyAccount } from './support/passkey-account.js';
import {
  existingSignInMailIds,
  latestSignInCode,
  sessionCookieName,
} from './support/admin-session.js';
import {
  expireConsumedStaffCodeCooldown,
  withDatabase,
} from './support/database.js';

async function authenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send(
    'WebAuthn.addVirtualAuthenticator',
    {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  return { cdp, authenticatorId };
}
async function security(page: Page) {
  const desktop = page.getByTitle('Konto & Sicherheit', { exact: true });
  if (await desktop.isVisible()) await desktop.click();
  else {
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Konto', exact: true })
      .getByRole('button', { name: 'Sicherheit', exact: true })
      .click();
  }
  const sheet = page.getByRole('dialog', { name: 'Sicherheit', exact: true });
  await expect(sheet).toBeVisible();
  await expect(
    sheet.getByRole('button', { name: 'Passkey hinzufügen', exact: true }),
  ).toBeEnabled();
  return sheet;
}
async function session(page: Page, age = false) {
  const cookie = (await page.context().cookies()).find(
    (item) => item.name === sessionCookieName,
  );
  if (!cookie) throw new Error('Authenticated staff session missing');
  const hash = createHash('sha256').update(cookie.value).digest('hex');
  return withDatabase(async (query) => {
    // Real database clock fixture, scoped to this unique account's exact cookie.
    // Test-only: age both cookie creation and its explicit genuine sign-in proof.
    if (age)
      await query(
        "update staff_session set created_at=now()-interval '10 minutes', authenticated_at=now()-interval '10 minutes', proven_at=null, last_seen_at=now() where token_hash=$1",
        [hash],
      );
    const { rows } = await query(
      'select s.id, s.created_at, s.proven_at, s.revoked_at, a.email from staff_session s join staff_account a on a.id=s.account_id where s.token_hash=$1',
      [hash],
    );
    if (rows.length !== 1)
      throw new Error('Unique staff session fixture missing');
    return { ...rows[0], hash } as {
      id: string;
      created_at: Date;
      proven_at: Date | null;
      revoked_at: Date | null;
      email: string;
      hash: string;
    };
  });
}
async function add(page: Page, sheet: Awaited<ReturnType<typeof security>>) {
  const verified = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/auth/passkeys/register/verify',
  );
  await sheet
    .getByRole('button', { name: 'Passkey hinzufügen', exact: true })
    .click();
  expect((await verified).status()).toBe(201);
  await expect(sheet.getByRole('status')).toHaveText('Passkey hinzugefügt.');
}

for (const mode of ['fresh', 'email', 'passkey'] as const) {
  test('inline registration step-up: ' + mode, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      baseURL,
      locale: 'de-DE',
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    let dispose: (() => Promise<void>) | undefined;
    try {
      const existing = await authenticator(page);
      dispose = await provisionPasskeyAccount(browser, page);
      const sheet = await security(page);
      if (mode === 'passkey') await add(page, sheet);
      const before = await session(page, mode !== 'fresh');
      const url = page.url();
      const paths: string[] = [];
      page.on('request', (request) =>
        paths.push(new URL(request.url()).pathname),
      );
      if (mode === 'fresh') {
        await add(page, sheet);
        expect(paths.some((path) => path.startsWith('/auth/step-up/'))).toBe(
          false,
        );
      } else {
        const rejected = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
            '/auth/passkeys/register/options',
        );
        await sheet
          .getByRole('button', { name: 'Passkey hinzufügen', exact: true })
          .click();
        expect((await rejected).status()).toBe(403);
        const inline = sheet.getByRole('region', {
          name: 'Identität bestätigen',
          exact: true,
        });
        await expect(inline).toBeVisible();
        await expect(inline).toContainText('Du bleibst angemeldet');
        if (mode === 'passkey') {
          // Prove with the existing device, then enroll a different authenticator.
          // The existing credential is intentionally excluded from registration.
          await page.route('**/auth/step-up/passkey/verify', async (route) => {
            const response = await route.fetch();
            expect(response.status()).toBe(204);
            await existing.cdp.send('WebAuthn.removeVirtualAuthenticator', {
              authenticatorId: existing.authenticatorId,
            });
            await authenticator(page);
            await route.fulfill({ response });
          });
        }
        if (mode === 'email') {
          // The aged session fixture also needs its original mail cooldown to have elapsed.
          await expireConsumedStaffCodeCooldown(before.email);
          const previousMail = await existingSignInMailIds(before.email);
          const since = Date.now();
          await inline
            .getByRole('button', {
              name: 'Code per E-Mail senden',
              exact: true,
            })
            .click();
          const code = await latestSignInCode(
            before.email,
            since,
            previousMail,
          );
          await inline.getByLabel('E-Mail-Code', { exact: true }).fill(code);
        }
        const registered = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
            '/auth/passkeys/register/verify',
        );
        if (mode === 'email')
          await inline
            .getByRole('button', {
              name: 'Bestätigen und fortfahren',
              exact: true,
            })
            .click();
        else
          await inline
            .getByRole('button', {
              name: 'Mit vorhandenem Passkey bestätigen',
              exact: true,
            })
            .click();
        // No second click on Add: proof resumes the interrupted registration automatically.
        expect((await registered).status()).toBe(201);
        await expect(inline).toHaveCount(0);
        await expect(sheet.getByRole('status')).toHaveText(
          'Passkey hinzugefügt.',
        );
      }
      const after = await session(page);
      expect(after.hash === before.hash).toBe(true);
      expect(after.id).toBe(before.id);
      expect(after.created_at).toEqual(before.created_at);
      expect(after.revoked_at).toBeNull();
      if (mode !== 'fresh') expect(after.proven_at).not.toBeNull();
      expect(page.url()).toBe(url);
      await expect(sheet).toBeVisible();
      expect(paths).not.toContain('/auth/logout');
      expect((await context.request.get('/auth/identity')).status()).toBe(200);
    } finally {
      await context.close();
      await dispose?.();
    }
  });
}
