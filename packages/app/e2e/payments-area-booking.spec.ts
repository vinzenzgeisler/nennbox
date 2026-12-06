import { expect, test } from '@playwright/test';
import { openPayments } from './support/payments-area.js';

// Books a part payment on a seeded open invoice and sends a reminder; mutates shared rows.
test('books a part payment and sends a reminder from the open-items list', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  try {
    await openPayments(page, 1440);
    await page.getByRole('tab', { name: 'Offene Posten' }).click();
    const first = page.locator('.nb-app-table tbody tr').first();
    await expect(first).toBeVisible();
    await first.getByRole('button').first().click();
    const drawer = page.getByRole('dialog', { name: /^Rechnung / });
    await drawer.getByRole('button', { name: 'Zahlung buchen' }).click();
    const form = page.getByRole('dialog', { name: 'Zahlung buchen' });
    await form.getByLabel('Betrag in Euro').fill('1,00');
    await form
      .getByLabel('Notiz für die Buchhaltung')
      .fill('Teilzahlung im Test');
    await form.getByRole('button', { name: 'Zahlung buchen' }).click();
    await expect(drawer.getByText('Teilzahlung im Test')).toBeVisible();
    await drawer
      .getByRole('button', { name: /^Erinnerung \d senden$/ })
      .click();
    await expect(drawer.getByText(/Stufe \d, manuell/)).toBeVisible();
  } finally {
    await context.close();
  }
});
