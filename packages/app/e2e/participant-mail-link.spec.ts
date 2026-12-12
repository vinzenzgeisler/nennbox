import { expect, test } from '@playwright/test';
import { expireStepUp } from './support/database.js';

import { registerAndMailLink } from './support/participant-mail-link.js';

// #291: The personal link inside a participant mail opens the portal directly,
// works more than once (mail scanners following GET consume nothing), and
// "überall abmelden" ends every session of the registration.
test('personal mail link opens the portal twice and sign-out-everywhere ends both sessions', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const { link } = await registerAndMailLink(page, request, false);
  // First open: the SPA redeems the fragment, drops it from the URL and
  // shows the authenticated portal.
  const first = await (await browser.newContext()).newPage();
  await first.goto(link);
  await expect(
    first.getByRole('heading', { level: 1, name: 'Persönliche-Link-Rallye' }),
  ).toBeVisible({ timeout: 60_000 });
  expect(new URL(first.url()).hash).toBe('');
  await expect(
    first.getByRole('button', { name: 'Abmelden', exact: true }),
  ).toBeVisible();
  // Second open of the same mailed link (a forwarded copy, a second device, a
  // mail scanner that followed it earlier): still a full session of its own.
  const second = await (await browser.newContext()).newPage();
  await second.goto(link);
  await expect(
    second.getByRole('heading', { level: 1, name: 'Persönliche-Link-Rallye' }),
  ).toBeVisible({ timeout: 60_000 });
  // "Überall abmelden" in the first session kills every credential of the
  // registration, so the second session is gone after a reload.
  await first.getByRole('button', { name: 'Überall abmelden' }).click();
  await expect(
    first.getByRole('heading', { name: 'Persönlichen Link anfordern' }),
  ).toBeVisible();
  await second.reload();
  await expect(
    second.getByRole('heading', { name: 'Persönlichen Link anfordern' }),
  ).toBeVisible();
});

// #291, owner decision 10.12.: protected details are asked with the postal
// code of the registered address (as with a parcel service), not a second mail.
test('personal mail link: protected address is masked until the postal code is answered', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const { link, address, name } = await registerAndMailLink(
    page,
    request,
    true,
  );
  const portal = await (await browser.newContext()).newPage();
  await portal.goto(link);
  await expect(portal.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 60_000,
  });
  // A link younger than 15 minutes still unlocks on its own. Let that window
  // run out, as it does when the mail is opened later.
  const openData = () =>
    portal
      .locator('details > summary', { hasText: 'Angaben und Änderungsanträge' })
      .first()
      .click();
  await expireStepUp(address);
  await portal.reload();
  await openData();
  await expect(
    portal.getByRole('heading', { name: 'Geschützte Angaben', exact: true }),
  ).toBeVisible();
  await expect(portal.getByText('••••••').first()).toBeVisible();
  await expect(portal.getByText('Rennweg 7')).toHaveCount(0);
  await expect(portal.getByText('70173')).toHaveCount(0);
  await expect(
    portal.getByRole('textbox', { name: 'Postleitzahl' }),
  ).toHaveCount(0);
  await portal.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  const dialog = portal.getByRole('dialog');
  await expect(dialog).toContainText('Postleitzahl deiner Anschrift');
  // A wrong answer: one shape, attempts left, nothing unlocked.
  await dialog.getByLabel('Postleitzahl').fill('10115');
  await dialog.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  await expect(dialog).toContainText('Du hast noch 4 Versuche');
  await expect(portal.getByText('Rennweg 7')).toHaveCount(0);
  // The right answer, typed with spaces: the address is visible, no mail was needed.
  await dialog.getByLabel('Postleitzahl').fill(' 70 173 ');
  await dialog.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    portal.getByRole('textbox', { name: 'Postleitzahl' }),
  ).toHaveValue('70173');
  await expect(
    portal.getByRole('textbox', { name: 'Straße', exact: true }),
  ).toHaveValue('Rennweg 7');
  await expect(
    portal.getByRole('heading', { name: 'Geschützte Angaben', exact: true }),
  ).toHaveCount(0);
  // Still unlocked after a reload (24 hours).
  await portal.reload();
  await openData();
  await expect(
    portal.getByRole('textbox', { name: 'Postleitzahl' }),
  ).toHaveValue('70173');
});
