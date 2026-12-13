import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openPayments, openPaymentsSection } from './support/payments-area.js';
import { adminApiHeaders } from './support/admin-session.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';

for (const width of [1440, 390]) {
  test(`warns when detected CSV safety columns are disabled at ${width}px`, async ({
    browser,
    request,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    try {
      await openPayments(page, width);
      // Transfer imports need a configured recipient; do not rely on a later spec.
      const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
      const headers = await adminApiHeaders(context);
      await ensurePaymentRecipient(async (path, method, data) => {
        const response = await request.fetch(`${api}${path}`, {
          method,
          headers,
          ...(data ? { data } : {}),
        });
        expect(response.ok()).toBe(true);
        return response.json();
      });
      await page.reload();
      await openPayments(page, width);
      await openPaymentsSection(page, width, 'Kontoauszug');
      const file = {
        name: 'safety.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'Buchungstag;Betrag;Verwendungszweck;Soll/Haben;Status\n01.12.2026;90,00;Startgeld;H;Gebucht\n02.12.2026;10,00;Belastung;S;Gebucht\n03.12.2026;20,00;Offen;H;Vorgemerkt\n',
        ),
      };
      const input = page.getByLabel('Kontoauszug (CAMT.053-XML oder CSV)');
      await input.setInputFiles(file);
      await expect(page.getByText(/1 Gutschriften über/)).toBeVisible();
      const indicator = page.getByLabel('Soll/Haben-Kennzeichen');
      await indicator.selectOption('');
      await expect(
        page.getByText(/Schutz deaktiviert: Die erkannte Soll/),
      ).toBeVisible();
      await expect(page.getByText(/2 Gutschriften über/)).toBeVisible();
      await page.getByLabel('Status (vorgemerkt)').selectOption('');
      const statusWarning = page.getByText(
        /Schutz deaktiviert: Die erkannte Statusspalte/,
      );
      await expect(statusWarning).toBeVisible();
      await expect(page.getByText(/3 Gutschriften über/)).toBeVisible();
      await statusWarning.scrollIntoViewIfNeeded();
      if (process.env.NENNBOX_DESIGN_EVIDENCE) {
        mkdirSync(process.env.NENNBOX_DESIGN_EVIDENCE, { recursive: true });
        await page.screenshot({
          path: `${process.env.NENNBOX_DESIGN_EVIDENCE}/bank-safety-${width}.png`,
          fullPage: true,
        });
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await indicator.selectOption('3');
      await expect(
        page.getByText(/Schutz deaktiviert: Die erkannte Soll/),
      ).toHaveCount(0);
      await input.setInputFiles(file);
      await expect(page.getByText(/Schutz deaktiviert/)).toHaveCount(0);
      await expect(page.getByText(/1 Gutschriften über/)).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
