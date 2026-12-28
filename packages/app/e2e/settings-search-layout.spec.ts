import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { openProfileEntry } from './support/settings.js';

test('desktop settings search aligns its count and event breadcrumb', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  await openProfileEntry(page, 'Einstellungen');
  const navigation = page.getByRole('navigation', {
    name: 'Abschnittsnavigation',
  });
  await expect(
    navigation.getByRole('link', { name: 'Alle Einstellungen' }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    navigation.getByRole('link', { name: 'Formular', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Einstellungen durchsuchen').fill('Kasse');
  const results = page.getByRole('region', { name: 'Gefundene Einstellungen' });
  await expect(results.getByRole('status')).toContainText(
    'Einstellungen gefunden',
  );
  const rows = results.locator('.nb-app-settings-list');
  await expect(rows).toBeVisible();
  const count = results.getByRole('status');
  const countBox = await count.boundingBox();
  const rowsBox = await rows.boundingBox();
  expect(countBox!.y + countBox!.height).toBeLessThan(rowsBox!.y);
  expect(Math.abs(countBox!.x - rowsBox!.x)).toBeLessThanOrEqual(1);
  expect(
    await count.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe('12.5px');
  const breadcrumb = page.locator('.nb-shell-event-breadcrumb');
  const eventBox = await breadcrumb.getByRole('combobox').boundingBox();
  const slashBox = await breadcrumb
    .getByText('/', { exact: true })
    .boundingBox();
  expect(slashBox!.x - eventBox!.x - eventBox!.width).toBeLessThanOrEqual(6);
  await expect(breadcrumb).toContainText('Einstellungen');
  const screenshotDirectory = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (screenshotDirectory) {
    mkdirSync(screenshotDirectory, { recursive: true });
    await page.screenshot({
      path: screenshotDirectory + '/settings-kasse-1440.png',
    });
  }
});
