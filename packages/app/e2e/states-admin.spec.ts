import { expect, test } from '@playwright/test';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry, openSettingsCard } from './support/settings.js';

test('administrative loading, empty and retry states preserve the shell and filters', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  const search = page.getByPlaceholder('In Nennungen suchen');
  await search.fill('definitely-no-matching-entry-398');
  await expect(
    page.getByRole('heading', { name: 'Keine Nennungen für diese Filter.' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Filter zurücksetzen', exact: true })
    .click();
  await expect(search).toHaveValue('');
  await expect(page.locator('.nb-entry-list-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Nachrichten', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Postausgang', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Betreff', exact: true })
    .fill('Ungesendeter Entwurf');
  await openProfileEntry(page, 'Einstellungen');
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/admin/organization', async (route) => {
    await wait;
    await route.fulfill({ status: 503, json: {} });
  });
  await openSettingsCard(page, 'Vereinsdaten');
  await expect(page.locator('.nb-skeleton[aria-busy="true"]')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Einstellungen' }),
  ).toBeVisible();
  release();
  await expect(
    page.getByRole('button', { name: 'Erneut versuchen', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Vereinsname' })).toHaveCount(
    0,
  );
  await page.unroute('**/admin/organization');
  await page
    .getByRole('button', { name: 'Erneut versuchen', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Speichern', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.nb-skeleton')).toHaveCount(0);
});
