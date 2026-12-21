import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { provisionPasskeyAccount } from './support/passkey-account.js';
import {
  existingSignInMailIds,
  latestSignInCode,
} from './support/admin-session.js';
import { expireConsumedStaffCodeCooldown } from './support/database.js';

const evidence = fileURLToPath(
  new URL('../../../.openclaw/evidence/passwords/', import.meta.url),
);
const password = 'Unique meadow lantern password 343!';
const replacement = 'New orchard lantern password 343!';

async function openSecurity(page: Page) {
  const account = page.getByRole('button', { name: 'Konto', exact: true });
  const desktop = page.getByTitle('Konto & Sicherheit', { exact: true });
  await expect(
    account.or(desktop).filter({ visible: true }).first(),
  ).toBeVisible();
  if (await account.isVisible()) {
    await account.click();
    await page
      .getByRole('dialog', { name: 'Konto', exact: true })
      .getByRole('button', { name: 'Sicherheit', exact: true })
      .click();
  } else await desktop.click();
  const dialog = page.getByRole('dialog', { name: 'Sicherheit', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}
async function signOut(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app');
  await page.getByRole('button', { name: 'Konto', exact: true }).click();
  const loggedOut = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/auth/logout',
  );
  await page
    .getByRole('dialog', { name: 'Konto', exact: true })
    .getByRole('button', { name: 'Abmelden', exact: true })
    .click();
  expect((await loggedOut).status()).toBe(204);
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
}
async function enterPassword(page: Page, email: string, value: string) {
  await page
    .getByRole('button', { name: 'Mit Passwort anmelden', exact: true })
    .click();
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(value);
}
async function submitPassword(page: Page, status: number) {
  const response = page.waitForResponse(
    (item) =>
      new URL(item.url()).pathname === '/auth/password/sign-in' &&
      item.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Mit Passwort anmelden', exact: true })
    .click();
  expect((await response).status()).toBe(status);
}

// Own membership, password and sessions: never reset or revoke the shared administrator.
test('password setup, wrong-password feedback, sign-in and mail-code reset on the real stack', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  if (!baseURL) throw new Error('The real-stack test requires a baseURL');
  const origin = new URL(baseURL).origin;
  const context = await browser.newContext({
    baseURL,
    locale: 'de-DE',
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const other = await browser.newContext({ baseURL, locale: 'de-DE' });
  const page = await context.newPage();
  let disposeAccount: (() => Promise<void>) | undefined;
  try {
    const address = page
      .waitForRequest(
        (request) =>
          new URL(request.url()).pathname === '/auth/email-code/request',
      )
      .then((request) => (request.postDataJSON() as { email: string }).email);
    disposeAccount = await provisionPasskeyAccount(browser, page);
    const email = await address;
    const dialog = await openSecurity(page);
    const settings = dialog.getByRole('region', {
      name: 'Passwort',
      exact: true,
    });
    await expect(settings).toContainText('Noch kein Passwort eingerichtet.');
    await settings.getByLabel('Neues Passwort', { exact: true }).fill(password);
    await settings.getByLabel('Passwort wiederholen').fill(password);
    const saved = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/auth/password' &&
        response.request().method() === 'POST',
    );
    await settings
      .getByRole('button', { name: 'Passwort festlegen', exact: true })
      .click();
    expect((await saved).status()).toBe(204);
    await expect(settings.getByRole('status')).toHaveText(
      'Passwort gespeichert.',
    );
    mkdirSync(evidence, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      // Changing desktop/phone navigation unmounts its sheet; reopen the real entry.
      await page.goto('/app');
      const security = await openSecurity(page);
      await expect(
        security.getByRole('region', { name: 'Passwort', exact: true }),
      ).toContainText('Ein Passwort ist eingerichtet.');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({ path: evidence + '/settings-' + width + '.png' });
    }

    await signOut(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await page.screenshot({
        path: evidence + '/entry-' + width + '.png',
        fullPage: true,
      });
    }
    await enterPassword(page, email, 'an incorrect password');
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: evidence + '/signin-' + width + '.png',
        fullPage: true,
      });
    }
    await submitPassword(page, 401);
    await expect(page.getByRole('alert')).toHaveText(
      'E-Mail-Adresse oder Passwort stimmt nicht.',
    );
    await expect(page.getByLabel('Passwort', { exact: true })).toHaveValue('');
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await submitPassword(page, 204);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();

    // An independent session proves that reset revokes actual prior server sessions.
    const second = await other.request.post('/auth/password/sign-in', {
      headers: { origin },
      data: { email, password },
    });
    expect(second.status()).toBe(204);
    expect((await other.request.get('/auth/identity')).status()).toBe(200);
    await signOut(page);
    await enterPassword(page, email, '');
    await page
      .getByRole('button', { name: 'Passwort vergessen?', exact: true })
      .click();
    // The setup sign-in just consumed a code; reset tests recovery, not resend cooldown.
    await expireConsumedStaffCodeCooldown(email);
    const previousMail = await existingSignInMailIds(email);
    const requested = Date.now();
    await page
      .getByRole('button', {
        name: 'Code zum Zurücksetzen senden',
        exact: true,
      })
      .click();
    await expect(page.getByLabel('Sechsstelliger Code')).toBeVisible();
    await page
      .getByLabel('Sechsstelliger Code')
      .fill(await latestSignInCode(email, requested, previousMail));
    await page.getByLabel('Neues Passwort', { exact: true }).fill(replacement);
    await page.getByLabel('Passwort wiederholen').fill(replacement);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: evidence + '/reset-390.png',
      fullPage: true,
      mask: [page.getByLabel('Sechsstelliger Code'), page.getByRole('status')],
    });
    const reset = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/auth/password/reset',
    );
    await page
      .getByRole('button', {
        name: 'Passwort zurücksetzen und anmelden',
        exact: true,
      })
      .click();
    expect((await reset).status()).toBe(204);
    await expect(page.getByRole('status')).toHaveText(
      'Dein Passwort wurde zurückgesetzt. Alle anderen Geräte wurden abgemeldet.',
    );
    expect((await other.request.get('/auth/identity')).status()).toBe(401);
    await page
      .getByRole('button', { name: 'Weiter zur Anwendung', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
    await signOut(page);
    await enterPassword(page, email, password);
    await submitPassword(page, 401);
    await page.getByLabel('Passwort', { exact: true }).fill(replacement);
    await submitPassword(page, 204);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
  } finally {
    for (const own of [context, other]) {
      await own.request
        .post('/auth/logout', { headers: { origin } })
        .catch(() => undefined);
      await own.close();
    }
    await disposeAccount?.();
  }
});
