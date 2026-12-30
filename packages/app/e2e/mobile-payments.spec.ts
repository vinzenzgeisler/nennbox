import { expect, test } from '@playwright/test';
import { shot, noSideScroll, inThumbZone } from './support/mobile-evidence.js';
import { signInAsAdmin } from './support/admin-session.js';
import { chooseEvent, openTab } from './support/phone.js';
import { openPayments, openPaymentsSection } from './support/payments-area.js';

async function phoneContext(browser: import('@playwright/test').Browser) {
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
  return { context, page, errors };
}

test('phone payments: subpages, compact rows, booking and reminder in the thumb zone', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    // Demo bank details are absent: explicitly enable the bank destination for this layout case.
    await page.route('**/admin/events/*/payments/overview', async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        json: {
          ...data,
          activeMethods: { ...data.activeMethods, transfer: true },
        },
      });
    });
    await openPayments(page, 390);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByText('Soll · fakturiert')).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-overview');

    // All former areas remain reachable as overview destinations, not a chooser.
    for (const name of [
      'Kontoauszug',
      'Kassenabschlüsse',
      'Fristen und Erinnerungen',
    ])
      // A parallel spec may hold an imported, not yet booked bank statement: the overview then
      // adds a second "Kontoauszug" row (with its pending count) beside the destination.
      await expect(
        page.locator('.nb-mrow-main').filter({ hasText: name }).first(),
      ).toBeVisible();
    await shot(page, 'payments-areas');

    await openPaymentsSection(page, 390, 'Offene Posten');
    const rows = page.locator('.nb-mrow');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(2);
    await expect(page.locator('.nb-app-table')).toHaveCount(0);
    const heights = await rows.evaluateAll((items) =>
      items.map((item) => Math.round(item.getBoundingClientRect().height)),
    );
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(56);
    await noSideScroll(page);
    await shot(page, 'payments-receivables');

    // Filter and sort share one sheet, with the result count on its button.
    await page.getByRole('button', { name: /^Filter und Sortierung/ }).click();
    const filter = page.getByRole('dialog', { name: 'Filter und Sortierung' });
    await expect(
      filter.getByRole('button', { name: /anzeigen$/ }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(filter).toHaveCount(0);

    // Opening an invoice: the actions sit in the sheet's footer, in reach of the thumb.
    await rows.first().getByRole('button').first().click();
    const sheet = page.getByRole('dialog', { name: /^Rechnung(?: |$)/ });
    await expect(sheet.locator('.nb-pay-invoice-summary h3')).toContainText(
      'offen',
    );
    await expect(
      sheet.getByText('Noch keine Buchungen.', { exact: true }),
    ).toHaveCount(0);
    await inThumbZone(page, 'Zahlung buchen');
    await expect(
      sheet
        .getByRole('button', { name: /^Erinnerung \d senden$/ })
        .or(sheet.getByRole('button', { name: 'Rechnung stornieren' }))
        .first(),
    ).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-invoice');
    // The booking form opens and is left again without booking.
    await sheet.getByRole('button', { name: 'Zahlung buchen' }).click();
    const form = page.getByRole('dialog', { name: 'Zahlung buchen' });
    await expect(form.getByLabel('Betrag in Euro')).toBeVisible();
    await form.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(form).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await openPaymentsSection(page, 390, 'Buchungen');
    await expect(rows.first()).toBeVisible();
    await noSideScroll(page);
    await shot(page, 'payments-journal');
    await openPaymentsSection(page, 390, 'Erstattungen');
    await expect(
      page
        .getByRole('heading', { name: /Keine Erstattungen/ })
        .or(rows.first()),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('phone payments: "Überfällige erinnern" is the main action only on the overdue filter', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { context, page, errors } = await phoneContext(browser);
  try {
    await signInAsAdmin(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nennungen', exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    await chooseEvent(page, 'Historischer Bergpreis 2027');
    await openTab(page, 'Zahlungen');
    await openPaymentsSection(page, 390, 'Offene Posten');
    await expect(page.locator('.nb-mrow').first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Überfällige erinnern' }),
    ).toHaveCount(0);
    // The overview row "Überfällige Posten" opens the list with the overdue filter on.
    await openPaymentsSection(page, 390, 'Überblick');
    await page.getByRole('button', { name: /Überfällige Posten/ }).click();
    await expect(
      page.getByRole('button', {
        name: 'Filter entfernen: Überfällig oder Teilbezahlt',
      }),
    ).toBeVisible();
    await inThumbZone(page, 'Überfällige erinnern');
    await page.getByRole('button', { name: 'Überfällige erinnern' }).click();
    // It asks first; nothing is sent here.
    const confirm = page.getByRole('dialog', { name: 'Überfällige erinnern?' });
    await expect(confirm).toBeVisible();
    await expect(
      confirm.getByRole('button', { name: 'Erinnerungen senden' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await noSideScroll(page);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
