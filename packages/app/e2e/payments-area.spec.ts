import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openPayments, openPaymentsSection } from './support/payments-area.js';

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
      // Phone (#316, Variante A): the overview is a card, two figures and a list of areas.
      if (width === 390) {
        await expect(page.getByText('Soll · fakturiert')).toBeVisible();
        await expect(page.getByText('Ist · eingegangen')).toBeVisible();
      } else {
        await expect(page.getByText('Soll (fakturiert)')).toBeVisible();
        await expect(page.getByText('Ist (eingegangen)')).toBeVisible();
        await expect(page.getByText('Nach Zahlungsart')).toBeVisible();
      }
      await shot('overview');

      await openPaymentsSection(page, width, 'Offene Posten');
      // Phone: compact rows instead of the table; the row button opens the invoice sheet.
      const phone = width === 390;
      const rows = page.locator(phone ? '.nb-mrow' : '.nb-app-table tbody tr');
      await expect(rows.first()).toBeVisible();
      expect(await rows.count()).toBeGreaterThan(2);
      await shot('receivables');
      await rows.first().getByRole('button').first().click();
      // Phone (#316): the sheet is titled "Rechnung" and leaves out an empty booking ledger.
      const drawer = page.getByRole('dialog', { name: /^Rechnung(?: |$)/ });
      await expect(drawer).toBeVisible();
      if (!phone)
        await expect(
          drawer.getByText('Buchungen dieser Rechnung'),
        ).toBeVisible();
      await shot('receivable-detail');
      await drawer.getByRole('button', { name: 'Schließen' }).click();
      await expect(drawer).toBeHidden();

      await openPaymentsSection(page, width, 'Buchungen');
      await expect(
        page.locator(phone ? '.nb-mrow' : '.nb-app-table tbody tr').first(),
      ).toBeVisible();
      // Phone: the export sits in the filter sheet's footer.
      if (phone)
        await page
          .getByRole('button', { name: /^Filter/ })
          .first()
          .click();
      await expect(
        page.getByRole('button', { name: 'CSV exportieren' }),
      ).toBeVisible();
      if (phone) await page.keyboard.press('Escape');
      await shot('journal');

      await openPaymentsSection(page, width, 'Erstattungen');
      await expect(
        page
          .getByRole('heading', { name: /Keine Erstattungen/ })
          .or(
            page.locator(phone ? '.nb-mrow' : '.nb-app-table tbody tr').first(),
          ),
      ).toBeVisible();
      await shot('refunds');
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
