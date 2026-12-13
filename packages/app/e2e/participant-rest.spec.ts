import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

const evidence = process.env.PORTAL_SCREENSHOT_DIR;
test('office reaches the shared change-approval queue on desktop and mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsAdmin(page);
  await page
    .getByRole('combobox', { name: 'Veranstaltung' })
    .selectOption({ label: 'Historischer Bergpreis 2027' });
  await page.getByRole('tab', { name: 'Änderungswünsche' }).click();
  await expect(
    page.getByRole('region', { name: 'Änderungswünsche freigeben' }),
  ).toBeVisible();
  await expect(
    page.getByText('Bis zur Freigabe gelten die bisherigen Angaben.', {
      exact: false,
    }),
  ).toBeVisible();
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    await page.screenshot({
      path: `${evidence}/approvals-1440.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole('region', { name: 'Änderungswünsche freigeben' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (evidence)
    await page.screenshot({
      path: `${evidence}/approvals-390.png`,
      fullPage: true,
    });
});
