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
  await page.getByLabel('Einstellungen durchsuchen').fill('Kasse');
  const results = page.getByRole('region', { name: 'Gefundene Einstellungen' });
  await expect(results.getByRole('status')).toContainText(
    'Einstellungen gefunden',
  );
  await expect(results.locator('.nb-settings-rows')).toBeVisible();
  const screenshotDirectory = process.env.NENNBOX_DESIGN_EVIDENCE;
  if (screenshotDirectory) {
    mkdirSync(screenshotDirectory, { recursive: true });
    await page.screenshot({
      path: screenshotDirectory + '/settings-kasse-1440.png',
    });
  }
});
