import { expect, test } from '@playwright/test';
import {
  expectParticipantReady,
  openParticipantSection,
} from './support/portal-navigation.js';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  mailTo,
  registerAndMailLink,
} from './support/participant-mail-link.js';

const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';

test('email change verifies new inbox and revokes existing links and devices', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const { link, address } = await registerAndMailLink(page, request, true);
  const context = await browser.newContext({ locale: 'de-DE' });
  const portal = await context.newPage();
  await portal.goto(link);
  await expectParticipantReady(portal, 'Persönliche-Link-Rallye');
  await openParticipantSection(portal, 'settings');
  const change = portal.getByRole('button', {
    name: 'E-Mail-Adresse ändern',
    exact: true,
  });
  await expect(change).toBeVisible({ timeout: 60_000 });
  const newAddress = `changed-${randomUUID()}@example.test`;
  const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (evidence) mkdirSync(evidence, { recursive: true });
  for (const width of [1440, 390]) {
    await portal.setViewportSize({ width, height: 900 });
    if (evidence)
      await portal.screenshot({
        path: `${evidence}/participant-reference-${width}.png`,
        fullPage: true,
      });
    await change.click();
    const dialog = portal.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    await dialog.getByLabel('Neue E-Mail-Adresse').fill(newAddress);
    const primary = dialog.locator('.nb-primary');
    await expect(primary).toHaveCount(1);
    await expect(primary.locator('.nb-button-signal')).toBeHidden();
    expect(
      await primary.evaluate((button) => {
        const styles = getComputedStyle(button);
        return (
          styles.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          styles.color !== styles.backgroundColor
        );
      }),
    ).toBe(true);
    expect(
      await portal.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (evidence)
      await portal.screenshot({
        path: `${evidence}/email-change-address-${width}.png`,
        fullPage: false,
      });
    await dialog
      .locator('button.nb-secondary', { hasText: 'Abbrechen' })
      .click();
  }
  await change.click();
  const dialog = portal.getByRole('dialog');
  await dialog.getByLabel('Neue E-Mail-Adresse').fill(newAddress);
  await dialog
    .getByRole('button', { name: 'Code an neue Adresse schicken' })
    .click();
  await expect(dialog.getByLabel('6-stelliger Code')).toBeVisible();
  const mail = await mailTo(request, newAddress, '');
  const code = mail.match(/\b\d{6}\b/)?.[0];
  expect(code).toBeTruthy();
  await dialog
    .getByLabel('6-stelliger Code')
    .fill('000000' === code ? '111111' : '000000');
  await dialog.getByRole('button', { name: 'Adresse bestätigen' }).click();
  await expect(dialog).toContainText('Das hat nicht geklappt');
  await expect(dialog).toContainText('Noch höchstens 4 Versuche');
  await expect(dialog).not.toContainText('Wir schicken einen Bestätigungscode');
  await expect(dialog).not.toContainText('Prüfe das Postfach');
  await dialog.getByLabel('6-stelliger Code').fill(code!);
  if (evidence) {
    for (const width of [1440, 390]) {
      await portal.setViewportSize({ width, height: 900 });
      await portal.screenshot({
        path: `${evidence}/email-change-code-${width}.png`,
        fullPage: false,
      });
    }
  }
  await dialog.getByRole('button', { name: 'Adresse bestätigen' }).click();
  await expect(
    portal.getByText(
      'E-Mail-Adresse geändert. Bitte fordere einen neuen Link an.',
    ),
  ).toBeVisible();
  const gone = await context.request.get(`${api}/public/driver-portal`);
  expect(gone.status()).toBe(404);
  // Start a fresh document: a same-document hash navigation deliberately
  // ignores the already redeemed token rather than attempting redemption again.
  await portal.goto('about:blank');
  await portal.goto(link);
  await expect(
    portal.getByText('Link nicht mehr gültig', { exact: false }),
  ).toBeVisible();
  await mailTo(
    request,
    address,
    'Alle bisherigen Links und Sitzungen sind ungültig.',
  );
  await context.close();
});
