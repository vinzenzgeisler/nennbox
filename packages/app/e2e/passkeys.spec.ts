import { openProfileEntry } from './support/settings.js';
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { provisionPasskeyAccount } from './support/passkey-account.js';

type Passkey = { id: string; name: string; lastUsedAt: string | null };
type DeviceSession = { id: string; current: boolean };

const evidence = fileURLToPath(
  new URL('../../../.openclaw/evidence/passkeys/', import.meta.url),
);

async function virtualAuthenticator(page: Page) {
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

async function presence(
  authenticator: { cdp: CDPSession; authenticatorId: string },
  enabled: boolean,
) {
  await authenticator.cdp.send('WebAuthn.setAutomaticPresenceSimulation', {
    authenticatorId: authenticator.authenticatorId,
    enabled,
  });
}

async function openSecurity(
  page: Page,
  section: 'security' | 'devices' = 'security',
) {
  const sessions = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/auth/sessions' &&
      response.request().method() === 'GET',
  );
  await openProfileEntry(page, 'Angemeldete Geräte');
  let dialog = page.getByRole('dialog', {
    name: 'Angemeldete Geräte',
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const response = await sessions;
  expect(response.status()).toBe(200);
  const data = (await response.json()) as { sessions: DeviceSession[] };
  await expect(
    dialog
      .getByRole('region', { name: 'Angemeldete Geräte' })
      .getByRole('listitem'),
  ).toHaveCount(data.sessions.length);
  if (section === 'security') {
    await dialog
      .getByRole('button', { name: 'Schließen', exact: true })
      .click();
    await openProfileEntry(page, 'Passkeys & Passwort');
    dialog = page.getByRole('dialog', {
      name: 'Passkeys & Passwort',
      exact: true,
    });
    await expect(dialog).toBeVisible();
  }
  return { dialog, sessions: data.sessions };
}

async function passkeySignIn(
  page: Page,
  authenticator: { cdp: CDPSession; authenticatorId: string },
) {
  // Discoverable WebAuthn requests require the active document; this test
  // keeps two independent device pages open in the same browser.
  await page.bringToFront();
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
  const verified = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        '/auth/passkeys/authenticate/verify' &&
      response.request().method() === 'POST',
  );
  // Keep conditional autofill from signing in before the explicit button is used.
  // Enable the virtual touch before native get() can reach CTAP2: enabling
  // presence after click() can leave an already-pending assertion suspended.
  await page.route(
    '**/auth/passkeys/authenticate/options',
    async (route) => {
      const response = await route.fetch();
      await presence(authenticator, true);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page
    .getByRole('button', { name: 'Mit Passkey anmelden', exact: true })
    .click();
  expect((await verified).status()).toBe(204);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible();
}

test('real passkey lifecycle and targeted device-session revocation', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  if (!baseURL) throw new Error('The real-stack test requires a baseURL');
  const origin = new URL(baseURL).origin;
  // Keep both the account and its sessions independent of other specs.
  const context = await browser.newContext({
    baseURL,
    locale: 'de-DE',
    hasTouch: true,
    viewport: { width: 1440, height: 1000 },
  });
  const otherContext = await browser.newContext({
    baseURL,
    locale: 'de-DE',
    viewport: { width: 1440, height: 1000 },
  });
  // This lifecycle exercises explicit sign-in. Conditional autofill may otherwise
  // legitimately complete while Playwright is still locating that button.
  for (const own of [context, otherContext])
    await own.addInitScript(() => {
      PublicKeyCredential.isConditionalMediationAvailable = async () => false;
    });
  const page = await context.newPage();
  const otherPage = await otherContext.newPage();
  const authenticator = await virtualAuthenticator(page);
  const otherAuthenticator = await virtualAuthenticator(otherPage);
  let name = '';
  const renamed = 'Work laptop renamed';
  let passkeyId: string | undefined;
  let disposeAccount: (() => Promise<void>) | undefined;
  try {
    disposeAccount = await provisionPasskeyAccount(browser, page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible();
    let { dialog } = await openSecurity(page);
    const registered = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/auth/passkeys/register/verify' &&
        response.request().method() === 'POST',
    );
    await expect(dialog.getByLabel('Name des Passkeys')).toHaveCount(0);
    await dialog
      .getByRole('button', { name: 'Passkey hinzufügen', exact: true })
      .click();
    const registration = await registered;
    const created = (await registration.json()) as { passkey: Passkey };
    passkeyId = created.passkey?.id;
    expect(registration.status()).toBe(201);
    expect(passkeyId).toBeTruthy();
    name = created.passkey.name;
    expect(name).toContain('Chrome');
    expect(created.passkey.lastUsedAt).toBeNull();
    const keyRow = () =>
      dialog
        .getByRole('region', { name: 'Passkeys', exact: true })
        .getByRole('listitem')
        .filter({ has: page.getByText(name, { exact: true }) });
    await expect(keyRow()).toContainText('Noch nicht genutzt');
    await expect(dialog.getByRole('status')).toHaveText('Passkey hinzugefügt.');

    mkdirSync(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/security-1440.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    // Reopen via the real phone account sheet, not a desktop dialog resized to fit.
    await page.goto('/app');
    ({ dialog } = await openSecurity(page));
    await expect(keyRow()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: `${evidence}/security-390.png`,
      fullPage: false,
    });

    await presence(authenticator, false);
    await dialog
      .getByRole('button', { name: 'Schließen', exact: true })
      .click();
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    const loggedOut = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/auth/logout',
    );
    await page
      .getByRole('dialog', { name: 'Konto', exact: true })
      .getByRole('button', { name: 'Abmelden', exact: true })
      .click();
    expect((await loggedOut).status()).toBe(204);
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await expect(
        page.getByRole('button', { name: 'Mit Passkey anmelden', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: `${evidence}/signin-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const usedSince = Date.now();
    await passkeySignIn(page, authenticator);
    const first = await openSecurity(page);
    dialog = first.dialog;
    const ownSession = first.sessions.find((session) => session.current);
    expect(ownSession).toBeDefined();
    await expect(keyRow()).toContainText('Zuletzt genutzt:');
    await expect(keyRow()).not.toContainText('Noch nicht genutzt');
    const keysResponse = await context.request.get('/auth/passkeys');
    expect(keysResponse.status()).toBe(200);
    const keys = (await keysResponse.json()) as { passkeys: Passkey[] };
    const used = keys.passkeys.find((key) => key.id === passkeyId);
    expect(Date.parse(used?.lastUsedAt ?? '')).toBeGreaterThanOrEqual(
      usedSince - 1000,
    );

    await keyRow()
      .getByRole('button', { name: 'Umbenennen', exact: true })
      .click();
    const edit = dialog.getByRole('listitem').filter({
      has: page.getByRole('button', { name: 'Speichern', exact: true }),
    });
    await edit.getByLabel('Name des Passkeys').fill(renamed);
    await edit.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(dialog.getByText(renamed, { exact: true })).toBeVisible();
    await page.reload();
    ({ dialog } = await openSecurity(page));
    await expect(dialog.getByText(renamed, { exact: true })).toBeVisible();

    // Copy only our virtual credential to a second authenticator. This produces
    // a genuinely new server session without another shared-account mail code.
    const { credentials } = await authenticator.cdp.send(
      'WebAuthn.getCredentials',
      {
        authenticatorId: authenticator.authenticatorId,
      },
    );
    expect(credentials).toHaveLength(1);
    await otherAuthenticator.cdp.send('WebAuthn.addCredential', {
      authenticatorId: otherAuthenticator.authenticatorId,
      credential: credentials[0],
    });
    await presence(otherAuthenticator, false);
    await otherPage.goto('/app');
    await passkeySignIn(otherPage, otherAuthenticator);
    const second = await openSecurity(otherPage, 'devices');
    const targetIndex = second.sessions.findIndex(
      (session) => session.id === ownSession!.id,
    );
    expect(targetIndex).toBeGreaterThanOrEqual(0);
    expect(second.sessions[targetIndex].current).toBe(false);
    expect(second.sessions).toHaveLength(2);
    await expect(
      second.dialog.getByRole('button', {
        name: 'Alle anderen abmelden',
        exact: true,
      }),
    ).toBeVisible();
    await otherPage.screenshot({
      path: `${evidence}/security-two-sessions-1440.png`,
    });
    await otherPage.setViewportSize({ width: 390, height: 844 });
    await otherPage.goto('/app');
    const mobile = await openSecurity(otherPage, 'devices');
    await expect(
      mobile.dialog.getByRole('button', { name: 'Abmelden', exact: true }),
    ).toBeVisible();
    await otherPage.screenshot({
      path: `${evidence}/security-two-sessions-390.png`,
      fullPage: false,
    });
    await mobile.dialog
      .getByRole('button', { name: 'Schließen', exact: true })
      .click();
    const mobilePasskeys = await openSecurity(otherPage);
    const mobileKey = mobilePasskeys.dialog
      .getByRole('listitem')
      .filter({ has: otherPage.getByText(renamed, { exact: true }) });
    await mobileKey
      .getByRole('button', { name: 'Passkey verwalten', exact: true })
      .click();
    await expect(
      otherPage.getByRole('dialog', { name: renamed, exact: true }),
    ).toBeVisible();
    await otherPage.screenshot({
      path: `${evidence}/security-actions-390.png`,
      fullPage: false,
    });
    const actionSheet = otherPage.getByRole('dialog', {
      name: renamed,
      exact: true,
    });
    const mobileRemove = actionSheet.getByRole('button', {
      name: 'Entfernen',
      exact: true,
    });
    await expect(mobileRemove).toHaveClass(/is-danger/);
    await mobileRemove.click();
    await expect(actionSheet.getByRole('alert')).toContainText(
      'Passkey wirklich entfernen?',
    );
    await otherPage.screenshot({
      path: `${evidence}/security-confirm-390.png`,
      fullPage: false,
    });
    await actionSheet
      .getByRole('alert')
      .getByRole('button', { name: 'Abbrechen', exact: true })
      .click();
    await expect(
      actionSheet.getByRole('button', { name: 'Entfernen', exact: true }),
    ).toBeVisible();
    await actionSheet
      .getByRole('button', { name: 'Abbrechen', exact: true })
      .click();
    await otherPage.setViewportSize({ width: 1440, height: 1000 });
    await otherPage.goto('/app');
    second.dialog = (await openSecurity(otherPage, 'devices')).dialog;
    // Use the exact API list rendered by this dialog to disambiguate identical
    // browser labels. Never click "Alle anderen abmelden" on the shared account.
    const devices = second.dialog.getByRole('region', {
      name: 'Angemeldete Geräte',
    });
    const revoked = otherPage.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/auth/sessions/${ownSession!.id}` &&
        response.request().method() === 'DELETE',
    );
    await devices
      .getByRole('listitem')
      .nth(targetIndex)
      .getByRole('button', { name: 'Abmelden', exact: true })
      .click();
    expect((await revoked).status()).toBe(204);
    await expect(second.dialog.getByRole('status')).toHaveText(
      'Gerät abgemeldet.',
    );
    expect((await context.request.get('/auth/identity')).status()).toBe(401);
    await presence(authenticator, false);
    await page.reload();
    await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();

    await second.dialog
      .getByRole('button', { name: 'Schließen', exact: true })
      .click();
    second.dialog = (await openSecurity(otherPage)).dialog;
    const renamedRow = second.dialog.getByRole('listitem').filter({
      has: otherPage.getByText(renamed, { exact: true }),
    });
    await renamedRow
      .getByRole('button', { name: 'Entfernen', exact: true })
      .click();
    const confirmation = renamedRow.getByRole('alert');
    await expect(confirmation).toContainText('Passkey wirklich entfernen?');
    await confirmation
      .getByRole('button', { name: 'Entfernen', exact: true })
      .click();
    await expect(renamedRow).toHaveCount(0);
    const remaining = await otherContext.request.get('/auth/passkeys');
    expect(remaining.status()).toBe(200);
    expect(
      ((await remaining.json()) as { passkeys: Passkey[] }).passkeys.some(
        (key) => key.id === passkeyId,
      ),
    ).toBe(false);
    passkeyId = undefined;
  } finally {
    // Cleanup is id-scoped even on assertion failure; never alter other passkeys
    // or sessions belonging to the seeded administrator.
    for (const ownContext of [otherContext, context]) {
      try {
        if (passkeyId) {
          const removed = await ownContext.request.delete(
            `/auth/passkeys/${passkeyId}`,
            {
              headers: { origin },
            },
          );
          if (removed.ok()) passkeyId = undefined;
        }
        await ownContext.request.post('/auth/logout', { headers: { origin } });
      } finally {
        await ownContext.close();
      }
    }
    await disposeAccount?.();
  }
});
