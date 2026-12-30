import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

test('reference entry list, embedded preview and selection interactions', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen' }),
  ).toBeVisible();
  // Other specs create one-entry events; the visual fixture needs the seeded multi-entry event.
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  const rows = page.locator('.nb-entry-list-row');
  await expect(rows.first()).toBeVisible();
  // Switching events deliberately clears the old preview; select this fixture's first entry.
  await rows.first().locator('[data-entry-action]').click();
  const preview = page.locator('.nb-preview-panel');
  await expect(
    preview.getByRole('heading', { name: 'Bis zur Zulassung' }),
  ).toBeVisible();
  const target = rows.nth(1);
  await target.locator('[data-entry-action]').click();
  await expect(target).toHaveClass(/is-selected/);
  const status = target.locator('.nb-entry-status-menu');
  await status.locator('summary').click();
  await page.keyboard.press('Escape');
  await expect(status).not.toHaveAttribute('open', '');
  await expect(preview).toBeVisible();
  await target.hover();
  await target.getByRole('checkbox').check();
  await expect(
    page.getByRole('region', { name: 'Massenaktionen' }),
  ).toBeVisible();
  const printButton = page.getByRole('button', {
    name: 'Drucken',
    exact: true,
  });
  await expect(
    page
      .locator('.nb-entry-filters')
      .getByRole('button', { name: 'Drucken', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.nb-entry-print-actions')).toHaveCount(0);
  const printBox = await printButton.boundingBox();
  const searchBox = await page
    .getByPlaceholder('In Nennungen suchen')
    .boundingBox();
  expect(Math.abs(printBox!.y - searchBox!.y)).toBeLessThanOrEqual(4);
  await printButton.click();
  const printDialog = page.getByRole('dialog', {
    name: 'Drucken',
    exact: true,
  });
  await expect(printDialog.getByLabel('Druckumfang')).toHaveValue('selection');
  await expect(
    printDialog.getByRole('option', { name: 'Auswahl (1)', exact: true }),
  ).toBeAttached();
  await expect(
    page.getByRole('button', { name: 'Druckeinstellungen', exact: true }),
  ).toHaveCount(0);
  await printDialog
    .getByRole('button', { name: 'Schließen', exact: true })
    .click();
  const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/selection-1440.png` });
  }
  await page
    .getByRole('button', { name: 'Auswahl aufheben', exact: true })
    .click();
  await target.locator('[data-entry-action]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.nb-entry-page')).not.toBeVisible();
  await rows.first().locator('[data-entry-action]').click();
  if (evidence) await page.screenshot({ path: `${evidence}/preview-1440.png` });
  await page.keyboard.press('Control+k');
  await expect(
    page.getByRole('dialog', { name: 'Suchen und springen' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toBeVisible();
});

test('desktop thumbnails stay at the name and the row keeps its height when a hint is too long', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  const row = page.locator('.nb-entry-list-row').first();
  await expect(row).toBeVisible();
  const person = row.locator('.nb-entry-list-person');
  const thumbnail = person.locator('img, .nb-entry-list-image-empty');
  const name = person.locator('strong');
  const beforeThumbnail = await thumbnail.boundingBox();
  const beforeName = await name.boundingBox();
  expect(Math.abs(beforeThumbnail!.y - beforeName!.y)).toBeLessThanOrEqual(1);
  const metadata = person.locator('.nb-entry-list-meta');
  const beforeMetadata = await metadata.boundingBox();
  // Exercise an overlong hint without mutating the shared seeded entry on the server.
  await metadata.evaluate((element) => {
    const hint = document.createElement('small');
    hint.textContent = 'Zusätzlicher mehrzeiliger Hinweis zur Nennung. '.repeat(
      12,
    );
    element.append(hint);
  });
  const afterMetadata = await metadata.boundingBox();
  // The hint drops out of the line instead of opening a third one.
  expect(afterMetadata!.height).toBe(beforeMetadata!.height);
  const afterThumbnail = await thumbnail.boundingBox();
  const afterName = await name.boundingBox();
  expect(Math.abs(afterThumbnail!.y - afterName!.y)).toBeLessThanOrEqual(1);
});
