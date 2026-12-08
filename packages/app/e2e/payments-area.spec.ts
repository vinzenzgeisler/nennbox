import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openPayments } from './support/payments-area.js';

// Read-only tour of the payment area on the seeded event at the three design widths.

for (const width of [1440, 1024, 390]) {
  test(`payment area shows overview, open items, journal and refunds at ${width}px`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shots = process.env.NENNBOX_PAYMENTS_SHOTS;
    if (shots) mkdirSync(shots, { recursive: true });
    const shot = async (name: string) => {
      if (shots)
        await page.screenshot({
          path: `${shots}/${name}-${width}.png`,
          fullPage: true,
        });
    };
    try {
      await openPayments(page, width);
      await expect(page.getByText('Soll (fakturiert)')).toBeVisible();
      await expect(page.getByText('Ist (eingegangen)')).toBeVisible();
      await expect(page.getByText('Nach Zahlungsart')).toBeVisible();
      await shot('overview');

      await page.getByRole('tab', { name: 'Offene Posten' }).click();
      const rows = page.locator('.nb-app-table tbody tr');
      await expect(rows.first()).toBeVisible();
      expect(await rows.count()).toBeGreaterThan(2);
      await shot('receivables');
      await rows.first().getByRole('button').first().click();
      const drawer = page.getByRole('dialog', { name: /^Rechnung / });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByText('Buchungen dieser Rechnung')).toBeVisible();
      await shot('receivable-detail');
      await drawer.getByRole('button', { name: 'Schließen' }).click();
      await expect(drawer).toBeHidden();

      await page.getByRole('tab', { name: 'Buchungen' }).click();
      await expect(
        page.locator('.nb-app-table tbody tr').first(),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'CSV exportieren' }),
      ).toBeVisible();
      await shot('journal');

      await page.getByRole('tab', { name: 'Erstattungen' }).click();
      await expect(
        page
          .getByRole('heading', { name: /Keine Erstattungen/ })
          .or(page.locator('.nb-app-table tbody tr').first()),
      ).toBeVisible();
      await shot('refunds');
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
