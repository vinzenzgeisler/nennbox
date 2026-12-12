import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';

// Variante A (#316): every phone view at 390 px with touch. With NENNBOX_DESIGN_EVIDENCE set the
// screens are written there for the side-by-side comparison with the design. Read-only on the demo data.

const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
async function shot(page: Page, name: string) {
  if (!evidence) return;
  mkdirSync(evidence, { recursive: true });
  await page.waitForTimeout(600); // let a sheet finish sliding in
  await page.screenshot({ path: `${evidence}/mobile-a-${name}-390.png` });
}

async function phone(browser: import('@playwright/test').Browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await signInAsAdmin(page);
  return { context, page, errors };
}

const noSideScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

test('phone shell: all views render in the new frame without side scroll', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { context, page, errors } = await phone(browser);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await shot(page, 'nennungen');
  await page.evaluate(() => window.scrollTo(0, 500));
  await shot(page, 'nennungen-gescrollt');
  await page.evaluate(() => window.scrollTo(0, 0));
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await page.locator('summary[aria-label="Aktionen für die Liste"]').click();
  await shot(page, 'nennungen-menue');
  await page.getByRole('menuitem', { name: 'Auswählen' }).click();
  await page.locator('.nb-mrow-main').nth(1).click();
  await shot(page, 'nennungen-auswahl');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: /^Status: Alle/ }).click();
  await shot(page, 'nennungen-status');
  await page.keyboard.press('Escape');
  await page.locator('.nb-mrow').first().waitFor();
  await page.locator('.nb-float-search').click();
  await shot(page, 'nennungen-suche');
  await page
    .getByRole('button', { name: 'Ziffernblock für Startnummern' })
    .click();
  await shot(page, 'nennungen-ziffernblock');
  await page.locator('.nb-search-done').click();
  for (const [name, heading] of [
    ['Übersicht', 'Übersicht'],
    ['Zahlungen', 'Zahlungen'],
    ['Nachrichten', 'Nachrichten'],
  ] as const) {
    await nav.getByRole('button', { name }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: heading, exact: true }),
    ).toBeVisible();
    await shot(page, name.toLowerCase());
    await noSideScroll(page);
  }
  await page.getByRole('button', { name: 'Konto' }).click();
  await shot(page, 'konto');
  await page.keyboard.press('Escape');
  await nav.getByRole('button', { name: 'Nennungen' }).click();
  await page.locator('.nb-mrow-main').first().click();
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  await shot(page, 'nennung');
  await page.evaluate(() => window.scrollTo(0, 400));
  await shot(page, 'nennung-gescrollt');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Aktionen', exact: true }).click();
  await shot(page, 'nennung-aktionen');
  expect(errors).toEqual([]);
  await context.close();
});
