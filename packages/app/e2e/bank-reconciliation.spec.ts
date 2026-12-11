import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { adminApiHeaders } from './support/admin-session.js';
import { withDatabase } from './support/database.js';
import { ensurePaymentRecipient } from './support/payment-recipient.js';
import { openPayments, openPaymentsSection } from './support/payments-area.js';

// Imports a CAMT.053 statement, confirms the proposal and checks the invoice is paid. Books a
// real payment on a seeded open invoice, and picks invoices away from the first rows other specs use.
const camt = (reference: string, cents: number, note: string, day: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt>
<Acct><Id><IBAN>DE00123456780000000000</IBAN></Id></Acct>
<Ntry><Amt Ccy="EUR">${(cents / 100).toFixed(2)}</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
<BookgDt><Dt>${day}</Dt></BookgDt><NtryDtls><TxDtls>
<RltdPties><Dbtr><Nm>Unbekannter Zahler</Nm></Dbtr></RltdPties>
<RmtInf><Ustrd>Nenngeld ${reference} ${note}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">12.34</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
<BookgDt><Dt>${day}</Dt></BookgDt><NtryDtls><TxDtls>
<RmtInf><Ustrd>Spende ${note}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">50.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
<BookgDt><Dt>${day}</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;

for (const [index, width] of [1440, 390].entries()) {
  test(`reconciles a CAMT.053 statement against an open invoice at ${width}px`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    const api = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
    try {
      await openPayments(page, width);
      const eventId = await page
        .getByRole('combobox', { name: 'Veranstaltung' })
        .inputValue();
      const headers = {
        ...(await adminApiHeaders(context)),
        'content-type': 'application/json',
      };
      await ensurePaymentRecipient(async (path, method, data) => {
        const response = await request.fetch(`${api}${path}`, {
          method,
          headers,
          ...(data ? { data } : {}),
        });
        return response.json().catch(() => null);
      });
      const [invoice] = await withDatabase(
        async (query) =>
          (
            await query(
              `SELECT i.id, i.payment_reference AS reference, i.total_cents AS total FROM invoice i
             WHERE i.event_id = $1 AND i.status = 'open' AND i.total_cents > 0
               AND NOT EXISTS (SELECT 1 FROM invoice_payment p WHERE p.invoice_id = i.id)
             ORDER BY i.payment_reference OFFSET $2 LIMIT 1`,
              [eventId, 3 + index],
            )
          ).rows as Array<{ id: string; reference: string; total: number }>,
      );
      expect(invoice, 'seeded open invoice').toBeTruthy();
      const note = `Smoke${width}-${Date.now()}`;
      const file = join(mkdtempSync(join(tmpdir(), 'bank-')), 'auszug.xml');
      writeFileSync(
        file,
        camt(invoice!.reference, invoice!.total, note, '2026-12-01'),
      );
      await page.reload();
      await openPayments(page, width);
      await openPaymentsSection(page, width, 'Kontoauszug');
      const input = page.getByLabel('Kontoauszug (CAMT.053-XML oder CSV)');
      await input.setInputFiles(file);
      await expect(
        page.getByText(
          /2 Gutschriften über .* gefunden, davon 0 bereits importiert/,
        ),
      ).toBeVisible();
      await page
        .getByRole('button', { name: '2 Eingänge importieren' })
        .click();
      await expect(
        page.getByText(
          '2 Zahlungseingänge importiert, 0 waren bereits bekannt.',
        ),
      ).toBeVisible();
      // Importing books nothing.
      await expect(
        page.getByRole('button', { name: /^Sicher \(1\)/ }),
      ).toBeVisible();
      const open = await withDatabase(
        async (query) =>
          (
            await query(`SELECT status FROM invoice WHERE id = $1`, [
              invoice!.id,
            ])
          ).rows[0] as { status: string },
      );
      expect(open.status).toBe('open');
      // The same statement again: everything is already known.
      await input.setInputFiles(file);
      await expect(page.getByText(/davon 2 bereits importiert/)).toBeVisible();
      await expect(
        page.getByRole('button', { name: '0 Eingänge importieren' }),
      ).toBeDisabled();
      // Confirm the sure proposal.
      await expect(page.getByText(note).first()).toBeVisible();
      if (width === 390)
        await page
          .locator('.nb-mrows button', { hasText: note })
          .first()
          .click();
      await page.getByRole('button', { name: 'Bestätigen und buchen' }).click();
      await expect(page.getByText(/wurden als Zahlung gebucht/)).toBeVisible();
      await expect(
        page.getByRole('button', { name: /^Sicher \(0\)/ }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: /^Gebucht \(/ }),
      ).toBeVisible();
      const paid = await withDatabase(
        async (query) =>
          (
            await query(
              `SELECT i.status, p.amount_cents AS amount, p.method, p.reason
               FROM invoice i JOIN invoice_payment p ON p.invoice_id = i.id WHERE i.id = $1`,
              [invoice!.id],
            )
          ).rows as Array<{
            status: string;
            amount: number;
            method: string;
            reason: string;
          }>,
      );
      expect(paid).toEqual([
        {
          status: 'paid',
          amount: invoice!.total,
          method: 'transfer',
          reason: 'Kontoauszug-Abgleich vom 01.12.2026',
        },
      ]);
      // The donation stays unmatched and can be ignored with a reason.
      await page.getByRole('button', { name: /^Nicht zuordenbar \(/ }).click();
      if (width === 390)
        await page
          .locator('.nb-mrows button', { hasText: note })
          .first()
          .click();
      await page
        .getByRole('button', { name: 'Ignorieren', exact: true })
        .first()
        .click();
      const dialog = page.getByRole('dialog', { name: 'Eingang ignorieren' });
      await dialog.getByRole('textbox').fill('Spende, kein Startgeld');
      await dialog
        .getByRole('button', { name: 'Ignorieren', exact: true })
        .click();
      await expect(
        page.getByText('Der Eingang wurde ignoriert.'),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
