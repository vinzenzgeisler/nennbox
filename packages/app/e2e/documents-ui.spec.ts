import { openProfileEntry, openSettingsCard } from './support/settings.js';
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

async function signIn(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
}

function documentRow(page: import('@playwright/test').Page, name: string) {
  return page
    .locator('.admin-detail-view .nb-document-list li')
    .filter({ hasText: name });
}

test('Admin reviews and rejects real documents; list and preview refresh', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Anja Richter');
  const row = page.getByRole('row').filter({ hasText: 'Anja Richter' });
  await expect(row.locator('.nb-app-dots i').nth(1)).toHaveClass(
    'nb-app-dot-ok',
    { timeout: 90_000 },
  );
  await row.locator('button[data-entry-action]').click();
  const preview = page.getByRole('complementary', { name: 'Nennungsvorschau' });
  await expect(preview).toContainText('Hochgeladen');
  await expect(preview).toContainText(/Orga-Code [2-9A-HJKMNP-TV-Z]{5}/);
  await preview.getByRole('button', { name: 'Nennung öffnen' }).click();
  const detail = page.getByRole('region', {
    name: 'Nennung im Detail',
    exact: true,
  });
  await expect(detail).toBeVisible();
  await detail
    .getByRole('tablist', { name: 'Bereiche der Nennung' })
    .getByRole('tab', { name: /^Unterlagen/ })
    .click();
  await documentRow(page, 'Fahrerlizenz')
    .getByRole('button', { name: 'Prüfen' })
    .click();
  await expect(documentRow(page, 'Fahrerlizenz')).toContainText('Geprüft');
  await expect(page).toHaveURL(/\/entries\/[^/?]+\?tab=documents$/);
  await documentRow(page, 'Fahrzeugschein')
    .getByRole('button', { name: 'Ablehnen …' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: /Begründung/ })
    .fill('Dokument ist unleserlich.');
  await dialog.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(documentRow(page, 'Fahrzeugschein')).toContainText('Abgelehnt');
  await expect(documentRow(page, 'Fahrzeugschein')).toContainText(
    'Dokument ist unleserlich.',
  );
  await detail.getByRole('button', { name: /Nennungen$/ }).click();
  await expect(row.locator('.nb-app-dots i').nth(1)).toHaveClass(
    'nb-app-dot-missing',
  );
  await expect(row).not.toContainText('Unterlagen 1/2');
  await expect(preview).toContainText('Geprüft');
  await expect(preview).toContainText('Abgelehnt');
});

test('Bergpreis documents match the A7/A4 reference at three widths', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  const row = page.getByRole('row').filter({ hasText: 'Thomas Berger' });
  await expect(row.locator('.nb-app-dots i').nth(1)).toHaveClass(
    'nb-app-dot-missing',
    { timeout: 90_000 },
  );
  await row.locator('button[data-entry-action]').click();
  const preview = page.getByRole('complementary', { name: 'Nennungsvorschau' });
  await expect(preview).toContainText('Fahrerlizenz');
  await expect(preview).toContainText('Fahrzeugschein');
  const dir = process.env.DOCUMENTS_SCREENSHOT_DIR;
  if (dir) mkdirSync(dir, { recursive: true });
  // The reference preview starts at 1101px; below that rows open the detail.
  if (dir)
    await page.screenshot({
      path: `${dir}/ist-preview-1920x1080.png`,
      fullPage: false,
    });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    // At phone width the list shows the row with "Fehlt: …" as text (#316, replaces the symbols of #292).
    if (width === 390)
      await expect(
        page
          .locator('.nb-mrow')
          .filter({ hasText: 'Thomas Berger' })
          .locator('.nb-mrow-missing'),
      ).toContainText('Unterlagen');
    else
      await expect(row.locator('.nb-app-dots i').nth(1)).toHaveClass(
        'nb-app-dot-missing',
      );
    if (dir)
      await page.screenshot({
        path: `${dir}/ist-list-${width}x${height}.png`,
        fullPage: false,
      });
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await preview.getByRole('button', { name: 'Nennung öffnen' }).click();
  const detail = page.getByRole('region', {
    name: 'Nennung im Detail',
    exact: true,
  });
  await expect(detail.locator('code')).toHaveText(/^[2-9A-HJKMNP-TV-Z]{5}$/);
  await detail
    .getByRole('tablist', { name: 'Bereiche der Nennung' })
    .getByRole('tab', { name: /^Unterlagen/ })
    .click();
  await expect(documentRow(page, 'Fahrerlizenz')).toContainText('Geprüft');
  await expect(documentRow(page, 'Fahrzeugschein')).toContainText('Fehlt');
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(detail).toBeVisible();
    if (dir)
      await page.screenshot({
        path: `${dir}/ist-detail-${width}x${height}.png`,
        fullPage: false,
      });
  }
});

test('Admin configures document activation persistently', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  // Retain a real selection across settings so a stale preview cannot mask fresh list data.
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Thomas Berger');
  await page
    .getByRole('row')
    .filter({ hasText: 'Thomas Berger' })
    .locator('button[data-entry-action]')
    .click();
  await expect(
    page.getByRole('complementary', { name: 'Nennungsvorschau' }),
  ).toContainText('Fahrzeugschein');
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Unterlagen');
  const settings = page.getByRole('region', {
    name: 'Nennungsunterlagen',
  });
  await expect(settings).toBeVisible();
  const type = settings.getByRole('group', { name: 'Unterlage 2' });
  await expect(
    type.getByRole('heading', { name: 'Unterlage 2', exact: true }),
  ).toBeVisible();
  await expect(type.getByRole('textbox', { name: 'Name' })).toHaveValue(
    'Fahrzeugschein',
  );
  await type.getByRole('checkbox', { name: 'Aktiv' }).uncheck();
  await settings.getByRole('button', { name: 'Unterlagen speichern' }).click();
  await expect(settings.getByRole('status')).toContainText('gespeichert');
  await page.getByRole('button', { name: 'Nennungen', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Thomas Berger');
  const row = page.getByRole('row').filter({ hasText: 'Thomas Berger' });
  await expect(row.locator('.nb-app-dots i').nth(1)).toHaveClass(
    'nb-app-dot-ok',
  );
  await row.locator('button[data-entry-action]').click();
  await expect(
    page.getByRole('complementary', { name: 'Nennungsvorschau' }),
  ).not.toContainText('Fahrzeugschein');
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  await openProfileEntry(page, 'Einstellungen');
  await openSettingsCard(page, 'Unterlagen');
  await expect(settings).toBeVisible();
  await expect(
    settings
      .getByRole('group', { name: 'Unterlage 2' })
      .getByRole('checkbox', { name: 'Aktiv' }),
  ).not.toBeChecked();
  await settings
    .getByRole('group', { name: 'Unterlage 2' })
    .getByRole('checkbox', { name: 'Aktiv' })
    .check();
  await settings.getByRole('button', { name: 'Unterlagen speichern' }).click();
  await expect(settings.getByRole('status')).toContainText('gespeichert');
});
