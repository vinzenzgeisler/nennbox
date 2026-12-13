import { expect, test } from '@playwright/test';
import { openPayments, openPaymentsSection } from './support/payments-area.js';
import { shot, noSideScroll } from './support/mobile-evidence.js';

test('phone payment subpages, search, safe swipe and browser Back', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await openPayments(page, 390);
    await page
      .locator('.nb-mrow-main')
      .filter({ hasText: /^Auswertung/ })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Auswertung', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Nach Zahlungsart', exact: true }),
    ).toBeVisible();
    await shot(page, 'payment-analysis');
    await page.goBack();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Zahlungen', exact: true }),
    ).toBeVisible();
    await openPaymentsSection(page, 390, 'Offene Posten');
    await expect(
      page.getByRole('searchbox', { name: 'Suche', exact: true }),
    ).toHaveCount(0);
    await page.locator('.nb-float-search').click();
    await expect(
      page.getByRole('searchbox', { name: 'Suche', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Fertig', exact: true }).click();
    const row = page.locator('.nb-pay-receivables .nb-mrow').first();
    await expect(page.locator('.nb-pay-receivables summary')).toHaveCount(0);
    await expect(row.locator('.nb-mrow-text strong')).toHaveCSS(
      'white-space',
      'nowrap',
    );
    await expect(row.locator('.nb-mrow-text strong')).toHaveCSS(
      'text-overflow',
      'ellipsis',
    );
    const box = (await row.locator('.nb-mrow-main').boundingBox())!;
    const x = box.x + 30,
      y = box.y + box.height / 2;
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
    });
    for (let dx = 10; dx <= 100; dx += 10)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + dx, y }],
      });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await cdp.detach();
    await expect(row.locator('.nb-mrow-swipe-action')).toHaveText(
      'Zahlung buchen',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await row.locator('.nb-mrow-swipe-action').click();
    const booking = page.getByRole('dialog', {
      name: 'Zahlung buchen',
      exact: true,
    });
    await expect(booking.getByLabel('Betrag in Euro')).toBeVisible();
    await shot(page, 'payment-swipe-book');
    await page.goBack();
    await expect(booking).toHaveCount(0);
    await expect(
      page.getByRole('dialog', { name: 'Rechnung', exact: true }),
    ).toBeVisible();
    const invoice = page.getByRole('dialog', { name: 'Rechnung', exact: true });
    const chevron = invoice.locator('.nb-invoice-entry .nb-glyph').first();
    await expect(chevron).toBeVisible();
    const icon = (await chevron.boundingBox())!;
    expect(icon.width).toBeLessThanOrEqual(24);
    expect(icon.height).toBeLessThanOrEqual(24);
    // Opening the row with the keyboard exposes the same booking action in the sheet.
    await expect(
      invoice.getByRole('button', { name: 'Zahlung buchen', exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goBack();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Zahlungen', exact: true }),
    ).toBeVisible();
    await noSideScroll(page);
  } finally {
    await context.close();
  }
});
