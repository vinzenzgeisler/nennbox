import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEventOnPhone } from './support/phone.js';

// Read-only on the shared demo data (#292, part 1): the phone administration of the entry list and
// detail at 390 px with touch. Nothing is saved; dialogs and sheets are only opened and closed.

const evidence = process.env.NENNBOX_DESIGN_EVIDENCE;
async function shot(page: Page, name: string) {
  if (!evidence) return;
  mkdirSync(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/mobile-${name}-390.png` });
}

/** Touch long press: Playwright has no gesture for it, so drive the real touch pipeline. */
async function longPress(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  await page.waitForTimeout(700);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
}

test('phone entry list and detail: compact rows, sheets, selection, thumb-zone actions', async ({
  browser,
}) => {
  test.setTimeout(150_000);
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
  page.on('response', (response) => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${response.url()}`);
  });
  await signInAsAdmin(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await chooseEventOnPhone(page, 'Historischer Bergpreis 2027');
  const rows = page.locator('.nb-mrow');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(3);

  // Compact, uniform rows without the old desktop controls.
  await expect(page.locator('.nb-entry-list-row')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(
    page.getByRole('tablist', { name: 'Nennungsstatus' }),
  ).toHaveCount(0);
  // Owner 02.01.: Foto statt Startnummer. Every row leads with exactly one photo or placeholder.
  const rowCount = await rows.count();
  await expect(page.locator('.nb-mrow .nb-mrow-photo')).toHaveCount(rowCount);
  await expect(
    page.locator(
      '.nb-mrow .nb-mrow-photo > img, .nb-mrow .nb-mrow-photo > .nb-app-thumb',
    ),
  ).toHaveCount(rowCount);
  await expect(page.locator('.nb-mrows')).not.toContainText(/\d von 4/);
  // Rows are no longer equally high: "Fehlt: …" adds a line (#316, design A).
  const heights = await rows.evaluateAll((items) =>
    items.map((item) => Math.round(item.getBoundingClientRect().height)),
  );
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(64);
  await expect(page.locator('.nb-mrow .nb-menu')).toHaveCount(0);
  // Keyboard and screenreader counterpart to swipe and long press (#316, #329):
  // visually hidden without focus, >= 44 px on :focus-visible, opens the row sheet.
  const rowMore = page.getByRole('button', { name: /Weitere Aktionen für/ });
  expect(await rowMore.count()).toBe(await rows.count());
  const hiddenBox = (await rowMore.first().boundingBox())!;
  expect(hiddenBox.width).toBeLessThanOrEqual(1);
  expect(hiddenBox.height).toBeLessThanOrEqual(1);
  await rows
    .first()
    .locator('.nb-mrow-main')
    .evaluate((el: HTMLElement) => el.focus());
  await page.keyboard.press('Tab');
  await expect(rowMore.first()).toBeFocused();
  const focusedMoreBox = (await rowMore.first().boundingBox())!;
  expect(focusedMoreBox.width).toBeGreaterThanOrEqual(44);
  expect(focusedMoreBox.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  const rowSheet = page.getByRole('dialog', { name: /Aktionen für/ });
  await expect(rowSheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rowSheet).toHaveCount(0);
  await expect(rowMore.first()).toBeFocused();
  await expect(page.locator('.nb-mrow .nb-mrow-chevron').first()).toBeVisible();
  await expect(page.locator('.nb-mrow-pill').first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  // Print lives in the "…" menu, not above the list.
  await expect(
    page.getByRole('button', { name: 'Drucken', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Druckeinstellungen' }),
  ).toHaveCount(0);
  await shot(page, 'list');

  // The search opens from the round button of the floating bar and stays pinned while scrolling.
  await expect(page.locator('.nb-number-search')).toHaveCount(0);
  await page.locator('.nb-float-search').click();
  const search = page.locator('.nb-number-search');
  await expect(page.getByRole('searchbox', { name: 'Suche' })).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect
    .poll(async () => Math.round((await search.boundingBox())!.y))
    .toBeLessThanOrEqual(56);
  await page.evaluate(() => window.scrollTo(0, 0));

  // Number pad: digits narrow the list to the start number, no on-screen keyboard.
  const wanted = (await rows.first().locator('.nb-mrow-number').innerText())
    .replace(/^Nr\.\s*/, '')
    .trim();
  const digits = /^\d+$/.test(wanted) ? wanted : null;
  await page
    .getByRole('button', { name: 'Ziffernblock für Startnummern' })
    .click();
  const field = page.getByRole('searchbox', { name: 'Suche' });
  await expect(field).toHaveAttribute('inputmode', 'none');
  const pad = page.getByRole('group', { name: 'Ziffernblock' });
  const padBox = (await pad.boundingBox())!;
  for (const key of await pad.getByRole('button').all()) {
    const box = (await key.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  expect(padBox.y + padBox.height).toBeLessThanOrEqual(844);
  await shot(page, 'numpad');
  if (digits) {
    for (const digit of digits)
      await pad.getByRole('button', { name: digit, exact: true }).click();
    await expect(field).toHaveValue(digits);
    await expect(rows.first().locator('.nb-mrow-number')).toHaveText(
      `Nr. ${digits}`,
    );
  }
  await pad.getByRole('button', { name: 'Leeren' }).click();
  await expect(field).toHaveValue('');
  await page.locator('.nb-search-done').click();
  await expect(pad).toHaveCount(0);
  await expect(search).toHaveCount(0);

  // Status sheet replaces the tab strip: Escape closes it and focus returns to the chip.
  const statusChip = page.getByRole('button', { name: /^Status: Alle/ });
  await statusChip.click();
  const sheet = page.getByRole('dialog', { name: 'Status' });
  await expect(sheet).toBeVisible();
  await shot(page, 'status-sheet');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(statusChip).toBeFocused();
  // The platform back gesture arrives as the dialog's cancel event.
  await statusChip.click();
  await page.evaluate(() =>
    document
      .querySelector('dialog')!
      .dispatchEvent(new Event('cancel', { cancelable: true })),
  );
  await expect(sheet).toHaveCount(0);
  // Focus trap: Tab never leaves the sheet.
  await statusChip.click();
  for (let step = 0; step < 8; step += 1) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest('dialog')),
      ),
    ).toBe(true);
  }
  await page.keyboard.press('Escape');
  // Choosing a status filters the list.
  await statusChip.click();
  const options = sheet.getByRole('radio');
  const chosen = options.nth(1);
  const chosenLabel = ((await chosen.innerText()).split('\n')[0] ?? '').trim();
  await chosen.click();
  await expect(sheet).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: new RegExp(`^Status: ${chosenLabel}`) }),
  ).toBeVisible();
  await expect(page).toHaveURL(/acceptanceStatus=/);
  await page.getByRole('button', { name: /^Status:/ }).click();
  await sheet.getByRole('radio').first().click();

  // Filters and sorting share one sheet.
  await page.getByRole('button', { name: /^Filter und Sortierung/ }).click();
  const filter = page.getByRole('dialog', { name: 'Filter und Sortierung' });
  await expect(filter.getByLabel('Klasse')).toBeVisible();
  await expect(filter.getByLabel('Sortierung')).toBeVisible();
  await filter.getByLabel('Sortierung').selectOption('requestedStartNumber');
  await shot(page, 'filter-sheet');
  await page.keyboard.press('Escape');
  await expect(filter).toHaveCount(0);

  // The "…" menu holds print and the selection entry; selection has a button path.
  await page.locator('summary[aria-label="Aktionen für die Liste"]').click();
  await expect(page.getByRole('menuitem', { name: /^Drucken/ })).toBeVisible();
  await page.getByRole('menuitem', { name: /^Drucken/ }).click();
  const print = page.getByRole('dialog', { name: 'Drucken' });
  await expect(print).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('summary[aria-label="Aktionen für die Liste"]').click();
  const heightBefore = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  const chipsBefore = await page.locator('.nb-filter-chips').boundingBox();
  await page.getByRole('menuitem', { name: 'Auswählen' }).click();
  const bar = page.getByRole('region', { name: 'Massenaktionen' });
  // #488: the bar replaces the top bar in place; nothing overlaps or jumps.
  const barBox = (await bar.boundingBox())!;
  const chipsAfter = await page.locator('.nb-filter-chips').boundingBox();
  expect(barBox.y).toBe(0);
  expect(barBox.height).toBeGreaterThanOrEqual(48);
  expect(chipsAfter!.y).toBe(chipsBefore!.y);
  expect(chipsAfter!.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(
    heightBefore,
  );
  await expect(bar).toContainText('0 von');
  const boxes = page.getByRole('checkbox');
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await expect(bar).toContainText('2 von');
  await expect(boxes.nth(1)).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'selection');
  await bar.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);

  // Long press starts the selection with that row checked; a tap afterwards toggles.
  await longPress(page, '.nb-mrow >> nth=1 >> .nb-mrow-main');
  await expect(bar).toContainText('1 von');
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  await bar.getByRole('button', { name: 'Fertig' }).click();

  // Detail: the action bar replaces the floating navigation at the bottom edge, reachable by thumb.
  await rows.first().locator('.nb-mrow-main').click();
  const detail = page.locator('.nb-entry-page');
  await expect(detail).toBeVisible();
  await expect(page.locator('.nb-entry-sidebar-actions')).toHaveCount(0);
  await expect(detail.locator('.nb-app-thumb')).toHaveCount(0);
  const actions = page.getByRole('region', { name: 'Aktionen' });
  await expect(actions).toBeVisible();
  await expect(page.locator('.nb-float-nav')).toBeHidden();
  await expect(page.locator('.nb-entry-page-tabs')).toBeVisible();
  const placement = await page.evaluate(() => {
    const bar = document
      .querySelector('.nb-detail-action-bar')!
      .getBoundingClientRect();
    return { barTop: bar.top, barBottom: bar.bottom, height: innerHeight };
  });
  expect(placement.barBottom).toBeLessThanOrEqual(placement.height);
  expect(placement.barTop).toBeGreaterThan(placement.height * 0.7);
  for (const button of await actions.getByRole('button').all())
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(page, 'detail');
  await actions.getByRole('button', { name: 'Aktionen', exact: true }).click();
  const more = page.getByRole('dialog', { name: 'Aktionen' });
  await expect(more).toBeVisible();
  await expect(
    more.getByRole('button', { name: 'Nennung löschen …' }),
  ).toBeVisible();
  await shot(page, 'detail-sheet');
  await more.getByRole('button', { name: 'Nennung löschen …' }).click();
  await expect(more).toHaveCount(0);
  const confirm = page.getByRole('dialog', {
    name: 'Nennung löschen',
    exact: true,
  });
  await expect(confirm).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(detail).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  await context.close();
});

test('desktop widths keep the table list with checkboxes and tabs', async ({
  browser,
}) => {
  for (const width of [1440, 1024]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    await signInAsAdmin(page);
    await page
      .getByRole('combobox', { name: 'Veranstaltung' })
      .selectOption({ label: 'Historischer Bergpreis 2027' });
    await expect(page.locator('.nb-entry-list-row').first()).toBeVisible();
    await expect(page.locator('.nb-mrow')).toHaveCount(0);
    await expect(
      page.getByRole('tablist', { name: 'Nennungsstatus' }),
    ).toBeVisible();
    await expect(page.locator('.nb-number-search')).toHaveCount(0);
    await context.close();
  }
});
