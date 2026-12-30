import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent } from './support/phone.js';
import { openPaymentsSection } from './support/payments-area.js';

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
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
  // The demo event has the populated list; the default event of a fresh stack may be an empty one.
  await chooseEvent(page, 'Historischer Bergpreis 2027');
  await page.locator('.nb-mrow').first().waitFor({ timeout: 30_000 });
  return { context, page, errors };
}

const noSideScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

/** Every target of the frame is at least 44 px (WCAG 2.5.5 target size, iOS HIG). */
async function expectTargets(page: Page, selector: string) {
  for (const item of await page.locator(selector).all()) {
    const box = (await item.boundingBox())!;
    expect(box.height, selector).toBeGreaterThanOrEqual(43.5);
    expect(box.width, selector).toBeGreaterThanOrEqual(43.5);
  }
}

test('phone frame: floating bar, large title, account button, no brand bar or breadcrumb', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { context, page, errors } = await phone(browser);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.nb-admin-nav')).toBeHidden();
  await expect(page.locator('.nb-app-breadcrumb')).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: 'Veranstaltung' }),
  ).toHaveCount(0);
  await expect(nav.getByRole('button')).toHaveCount(4);
  await expectTargets(
    page,
    '.nb-float-tab, .nb-float-search, .nb-account-button',
  );
  const bar = await page.locator('.nb-float-nav').boundingBox();
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(844 - 16);
  await shot(page, 'nennungen');
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect(page.locator('.nb-mheader.is-condensed')).toBeVisible();
  await expect(page.locator('.nb-account-button')).toBeVisible();
  await shot(page, 'nennungen-gescrollt');
  await page.evaluate(() => window.scrollTo(0, 0));

  for (const [name, heading] of [
    ['Übersicht', 'Heute zu tun'],
    ['Zahlungen', 'Zahlungen'],
    ['Nachrichten', 'Nachrichten'],
  ] as const) {
    await nav.getByRole('button', { name }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: heading, exact: true }),
    ).toBeVisible();
    await expect(page.locator('.nb-account-button')).toBeVisible();
    if (name === 'Übersicht') {
      // The workbasket remains reachable through the floating bar, not hidden in Konto.
      const tasks = page.getByRole('region', {
        name: 'Heute zu tun',
        exact: true,
      });
      await expect(tasks).toBeVisible();
      await expect(tasks.locator('.nb-mrow').first()).toBeVisible();
    }
    await shot(page, name.toLowerCase());
    await noSideScroll(page);
  }
  // Offene Posten and the invoice sheet (content follows in part 2; only checked for breakage here).
  await nav.getByRole('button', { name: 'Zahlungen' }).click();
  await openPaymentsSection(page, 390, 'Offene Posten');
  await shot(page, 'offene-posten');
  await page.locator('.nb-mrow-main').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, 'rechnung');
  await page.keyboard.press('Escape');
  await nav.getByRole('button', { name: 'Nachrichten' }).click();
  // Tickets are the second segment under Nachrichten.
  const segment = page.getByRole('group', { name: 'Nachrichten und Tickets' });
  await segment.getByRole('button', { name: /^Tickets/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tickets', exact: true }),
  ).toBeVisible();
  await shot(page, 'tickets');
  await noSideScroll(page);

  // Account sheet: head, event, documents, settings, sign out set apart.
  await page.getByRole('button', { name: 'Konto', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Konto' });
  await expect(account.getByRole('button', { name: 'Abmelden' })).toBeVisible();
  await shot(page, 'konto');
  await account
    .getByRole('button', { name: /^Veranstaltung wechseln/ })
    .click();
  await shot(page, 'veranstaltung');
  await page.keyboard.press('Escape');
  for (const [entry, heading] of [
    ['Dokumente', 'Dokumente'],
    ['Einstellungen', 'Einstellungen'],
  ] as const) {
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Konto' })
      .getByRole('button', { name: entry, exact: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: heading, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Zurück zur Übersicht' }),
    ).toBeVisible();
    await shot(page, entry.toLowerCase());
    await noSideScroll(page);
    await nav.getByRole('button', { name: 'Nennungen' }).click();
  }
  expect(errors).toEqual([]);
  await context.close();
});

test('phone entry list: menu, selection bar, search, sheets', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { context, page, errors } = await phone(browser);
  await page.locator('.nb-mrow').first().waitFor({ timeout: 30_000 });
  await page.locator('summary[aria-label="Aktionen für die Liste"]').click();
  await shot(page, 'nennungen-menue');
  await page.getByRole('menuitem', { name: 'Auswählen' }).click();
  await page.locator('.nb-mrow-main').nth(1).click();
  await shot(page, 'nennungen-auswahl');
  await expect(page.getByRole('button', { name: /^Zulassen/ })).toHaveCount(0);
  await expect(
    page.locator('.nb-select-actions .nb-app-btn-primary'),
  ).toHaveText('Nachricht');
  await page.locator('.nb-mrow-main').nth(2).click();
  const accept = page.getByRole('button', {
    name: 'Zulassen (1)',
    exact: true,
  });
  await expect(accept).toBeEnabled();
  await shot(page, 'nennungen-auswahl-zulassen');
  const primaryBox = (await accept.boundingBox())!;
  const secondaryBox = (await page
    .getByRole('button', { name: 'Nachricht', exact: true })
    .boundingBox())!;
  expect(primaryBox.width).toBeGreaterThan(secondaryBox.width);
  await expectTargets(page, '.nb-select-actions button');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: /^Status: Alle/ }).click();
  await shot(page, 'nennungen-status');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Filter und Sortierung/ }).click();
  await shot(page, 'nennungen-filter');
  await page.keyboard.press('Escape');
  await page.locator('.nb-float-search').click();
  await shot(page, 'nennungen-suche');
  await page
    .getByRole('button', { name: 'Ziffernblock für Startnummern' })
    .click();
  await shot(page, 'nennungen-ziffernblock');
  await page.locator('.nb-search-done').click();
  expect(errors).toEqual([]);
  await context.close();
});

test('phone entry detail: header, Was fehlt, action bar instead of the floating bar, sheet', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { context, page, errors } = await phone(browser);
  await page.locator('.nb-mrow-main').first().click();
  await expect(page.locator('.nb-entry-page')).toBeVisible();
  await expect(page.locator('.nb-float-nav')).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Zurück zu den Nennungen' }),
  ).toBeVisible();
  await expect(page.locator('.nb-account-button')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Was fehlt' }),
  ).toBeVisible();
  await expectTargets(
    page,
    '.nb-detail-action-bar > *, .nb-mmissing li > button',
  );
  await noSideScroll(page);
  const duplicate = page.getByRole('button', {
    name: /Mögliche Doppelnennung · Nr. 69/,
  });
  await expect(duplicate).toHaveCount(1);
  await expect(
    page.getByText('Dieselbe Person ist mehrfach genannt', { exact: false }),
  ).toHaveCount(0);
  const tabs = page.locator('.nb-entry-page-tabs');
  await expect(tabs.getByRole('tab')).toHaveText([
    'Übersicht',
    'Unterlagen',
    'Nachrichten',
    'Verlauf',
  ]);
  expect(
    await tabs.evaluate((element) => element.scrollWidth),
  ).toBeLessThanOrEqual(await tabs.evaluate((element) => element.clientWidth));
  for (const tab of await tabs.getByRole('tab').all()) {
    expect(
      await tab.evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(await tab.evaluate((element) => element.clientWidth));
  }
  await shot(page, 'nennung');
  // Since #449 the warning opens the pair comparison; the other entry is opened from its column.
  await duplicate.click();
  const compare = page.getByRole('dialog', {
    name: 'Mögliche Doppelnennung',
    exact: true,
  });
  const other = compare
    .locator('.nb-record-comparison-column')
    .filter({ hasText: 'Startnummer · 69' });
  await expect(other).toHaveCount(1);
  await other.getByRole('button', { name: 'Nennung öffnen' }).click();
  await expect(compare).toHaveCount(0);
  // '69' alone also matches the origin entry (Nr. 169) before the navigation has finished.
  await expect(page.locator('.nb-mdetail-kicker')).toContainText(/Nr\. 69 ·/);
  await page.getByRole('button', { name: 'Zurück zu den Nennungen' }).click();
  await page.locator('.nb-mrow-main').first().click();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator('.nb-mheader.is-condensed')).toBeVisible();
  await shot(page, 'nennung-gescrollt');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Aktionen', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Aktionen' });
  await expect(sheet).toBeVisible();
  // The sheet panel is opaque from the first frame: only the backdrop is animated.
  const opacity = await sheet.evaluate(
    (dialog) => getComputedStyle(dialog).opacity,
  );
  expect(opacity).toBe('1');
  await shot(page, 'nennung-aktionen');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Zurück zu den Nennungen' }).click();
  await expect(page.locator('.nb-mrow').first()).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
