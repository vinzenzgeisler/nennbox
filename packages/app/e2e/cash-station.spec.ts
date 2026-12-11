import { expect, test } from '@playwright/test';
import { adminApiHeaders } from './support/admin-session.js';
import { openPayments, openPaymentsSection } from './support/payments-area.js';

for (const width of [1440, 390]) {
  test(`cash station books, prints a receipt and closes immutably at ${width}px`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    let paymentId = '';
    let eventId = '';
    let originalConfig: unknown;
    let headers: Record<string, string> = {};
    const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
    try {
      await openPayments(page, width);
      eventId = await page
        .getByRole('combobox', { name: 'Veranstaltung' })
        .inputValue();
      headers = {
        ...(await adminApiHeaders(context)),
        'content-type': 'application/json',
      };
      const configResponse = await request.get(
        `${api}/admin/events/${eventId}/registration-form-config`,
        { headers },
      );
      expect(configResponse.ok()).toBeTruthy();
      originalConfig = ((await configResponse.json()) as { config: unknown })
        .config;
      const config = originalConfig as { payments?: Record<string, unknown> };
      const configured = await request.put(
        `${api}/admin/events/${eventId}/registration-form-config`,
        {
          headers,
          data: {
            ...config,
            payments: {
              onlineEnabled: false,
              onlineMethods: [],
              bankTransfer: true,
              ...config.payments,
              onSite: true,
            },
          },
        },
      );
      expect(configured.ok()).toBeTruthy();
      await page.reload();
      await openPayments(page, width);
      await page
        .getByRole('button', { name: 'Veranstaltungsmodus: Kasse' })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Kasse', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Kasse öffnen', exact: true })
        .click();
      const opening = page.getByRole('dialog', { name: 'Kasse öffnen' });
      await opening
        .getByLabel('Bezeichnung der Kassensitzung')
        .fill(`Browsertest ${width}`);
      await opening.getByLabel('Anfangsbestand (Wechselgeld)').fill('20');
      await opening.getByLabel('Anfangsbestand (Wechselgeld)').fill('25,00');
      await opening
        .getByRole('button', { name: 'Kassensitzung öffnen' })
        .click();
      const invoice = page
        .getByRole('list', { name: 'Offene Rechnungen' })
        .getByRole('button')
        .first();
      await expect(invoice).toBeVisible();
      await invoice.click();
      const booking = page.getByRole('dialog', { name: 'Zahlung kassieren' });
      await booking
        .getByLabel('Zahlungsart')
        .selectOption(width === 390 ? 'card' : 'cash');
      const bookedResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith('/book') &&
          response.request().method() === 'POST',
      );
      await booking
        .getByRole('button', {
          name:
            width === 390
              ? 'Kartenzahlung bestätigen'
              : 'Barzahlung bestätigen',
        })
        .click();
      paymentId = (
        (await (await bookedResponse).json()) as { paymentId: string }
      ).paymentId;
      await expect(
        page.getByText('Zahlung gebucht.', { exact: true }),
      ).toBeVisible();
      const downloaded = page.waitForEvent('download');
      await page
        .getByRole('button', { name: 'Letzten Beleg herunterladen' })
        .click();
      expect((await downloaded).suggestedFilename()).toMatch(/\.pdf$/);
      const disabled = await request.put(
        `${api}/admin/events/${eventId}/registration-form-config?confirm=payment-change`,
        {
          headers,
          data: { ...config, payments: { ...config.payments, onSite: false } },
        },
      );
      expect(disabled.ok()).toBeTruthy();
      await page.reload();
      await openPayments(page, width);
      await page
        .getByRole('button', { name: 'Veranstaltungsmodus: Kasse' })
        .click();
      await expect(
        page.getByText(/Vor-Ort-Zahlung ist deaktiviert/),
      ).toBeVisible();
      await expect(
        page.getByRole('list', { name: 'Offene Rechnungen' }),
      ).toHaveCount(0);
      // Closing remains reachable after disabling onsite collection.
      const disabled = await request.put(
        `${api}/admin/events/${eventId}/registration-form-config?confirm=payment-change`,
        {
          headers,
          data: { ...config, payments: { ...config.payments, onSite: false } },
        },
      );
      expect(disabled.ok()).toBeTruthy();
      await page.reload();
      await openPayments(page, width);
      await page
        .getByRole('button', { name: 'Veranstaltungsmodus: Kasse' })
        .click();
      await expect(
        page.getByRole('list', { name: 'Offene Rechnungen' }),
      ).toHaveCount(0);
      await page
        .getByRole('button', { name: 'Kasse abschließen', exact: true })
        .click();
      const close = page.getByRole('dialog', { name: 'Kasse abschließen' });
      await expect(
        close.getByText('Anfangsbestand (Wechselgeld)', { exact: true }),
      ).toBeVisible();
      await close.getByLabel('Gezählter Bargeldbestand').fill('20');
      await close
        .getByRole('button', {
          name: 'Gezählten Bestand bestätigen und abschließen',
        })
        .click();
      await expect(
        page.getByText('Kassensitzung abgeschlossen.', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Kasse abschließen', exact: true }),
      ).toHaveCount(0);
      await page
        .getByRole('button', { name: `Browsertest ${width} · Abgeschlossen` })
        .click();
      await expect(
        page
          .getByRole('dialog', { name: 'Kassenbericht' })
          .getByText('Differenz (Ist − Soll)', { exact: true }),
      ).toBeVisible();
      const reportDownload = page.waitForEvent('download');
      await page
        .getByRole('button', { name: 'Abschluss-PDF herunterladen' })
        .click();
      expect((await reportDownload).suggestedFilename()).toBe(
        'Kassenabschluss.pdf',
      );
      await page
        .getByRole('dialog', { name: 'Kassenbericht' })
        .getByRole('button', { name: 'Schließen', exact: true })
        .last()
        .click();
      await page
        .getByRole('button', { name: 'Zur Zahlungsverwaltung' })
        .click();
      await openPaymentsSection(page, width, 'Kassenabschlüsse');
      await expect(
        page
          .getByRole('list', { name: 'Kassenabschlüsse' })
          .getByRole('button', { name: new RegExp(`Browsertest ${width}`) }),
      ).toBeVisible();
      const reportDownload = page.waitForEvent('download');
      await page
        .getByRole('button', { name: 'Abschluss-PDF herunterladen' })
        .click();
      expect((await reportDownload).suggestedFilename()).toMatch(/\.pdf$/);
      await page.screenshot({
        path: `test-results/cash-report-${width}.png`,
        fullPage: true,
      });
      await expect(page.locator('body')).toHaveJSProperty(
        'scrollWidth',
        await page.locator('body').evaluate((el) => el.clientWidth),
      );
    } finally {
      if (paymentId) {
        const reversed = await request.post(
          `${api}/admin/payments/${paymentId}/corrections`,
          {
            headers,
            data: { reason: 'Browsertest: Testbuchung zurücknehmen' },
          },
        );
        expect(reversed.ok()).toBeTruthy();
      }
      if (originalConfig && eventId) {
        const restored = await request.put(
          `${api}/admin/events/${eventId}/registration-form-config?confirm=payment-change`,
          { headers, data: originalConfig },
        );
        expect(restored.ok()).toBeTruthy();
      }
      await context.close();
    }
  });
}
