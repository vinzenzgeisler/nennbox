import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import { createCashReportPdf } from '@nennbox/artifacts/pdf';
import { createDatabase } from '../../adapter-postgres/src/database-service.js';
import { createCashDeskRepository } from '../../adapter-postgres/src/payments/cash/cash-desk.js';
import { createInvoicePaymentRepository } from '../../adapter-postgres/src/payments/billing-payments.js';
import { cashBoundaryFixture } from '../../adapter-postgres/src/payments/cash/cash-desk-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('correction versus closing lock order', () => {
  const h = cashBoundaryFixture();
  it.each(['close', 'correct'] as const)(
    'freezes membership when %s locks first',
    async (first) => {
      const f = await h.fixture();
      const payment = await h.book(f);
      const handles = await Promise.all(
        ['close', 'correct'].map((op) => {
          const address = new URL(url!);
          address.searchParams.set('application_name', `${f.session.id}-${op}`);
          return createDatabase(address.toString());
        }),
      );
      const [closer, corrector] = handles;
      const barrier = await h.handle.pool.connect();
      const waitForLock = async (op: string) => {
        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          const result = await h.handle.pool.query(
            "select 1 from pg_stat_activity where application_name=$1 and wait_event_type='Lock' and cardinality(pg_blocking_pids(pid))>0",
            [`${f.session.id}-${op}`],
          );
          if (result.rowCount) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error(`Missing lock barrier: ${op}`);
      };
      const run = (op: 'close' | 'correct') =>
        op === 'close'
          ? createCashDeskRepository(closer!.db).close(
              f.ctx,
              f.a.event.id,
              f.session.id,
              'cashier',
              first === 'close' ? 10000 : 0,
            )
          : createInvoicePaymentRepository(corrector!.db).correct(
              f.ctx,
              payment.paymentId,
              'cashier',
              'Race correction',
            );
      const pending: Promise<unknown>[] = [];
      try {
        await barrier.query('begin');
        await barrier.query('select id from invoice where id=$1 for update', [
          f.invoice.id,
        ]);
        const winner = run(first);
        pending.push(winner);
        await waitForLock(first);
        const second = first === 'close' ? 'correct' : 'close';
        const loser = run(second);
        pending.push(loser);
        await waitForLock(second);
        await barrier.query('commit');
        const results = await Promise.all(pending);
        const closed = results[first === 'close' ? 0 : 1];
        const expected = first === 'close' ? 10000 : 0;
        const reader = { ...f.ctx, permissions: new Set(['payment:refund']) };
        const reports = () => f.cash.reports(reader, f.a.event.id);
        const report = (await reports())!.sessions[0]!;
        expect(report).toEqual(closed);
        expect(report).toMatchObject({
          cashCents: expected,
          differenceCents: 0,
          payments: [{ amountCents: 10000, reversedCents: expected - 10000 }],
        });
        expect(
          report.payments.reduce(
            (n, p) => n + p.amountCents + (p.reversedCents ?? 0),
            0,
          ),
        ).toBe(report.cashCents);
        const pdfInput = {
          session: report,
          eventId: f.a.event.id,
          currency: 'EUR',
        };
        const pdf = await createCashReportPdf(pdfInput);
        expect((await PDFDocument.load(pdf)).getSubject()).toContain(
          `Bar-Soll: ${expected ? '100,00' : '0,00'}`,
        );
        // Even backdating a later correction cannot change frozen membership.
        await h.handle.db.execute(
          sql`update invoice_payment set occurred_at='2000-01-01' where reverses_payment_id=${payment.paymentId}`,
        );
        await expect(
          h.handle.db.execute(
            sql`update cash_session set closed_reversal_ids='{}' where id=${f.session.id}`,
          ),
        ).rejects.toThrow();
        const reread = (await reports())!.sessions[0]!;
        expect(reread).toEqual(report);
        expect(
          Buffer.from(
            await createCashReportPdf({ ...pdfInput, session: reread }),
          ),
        ).toEqual(Buffer.from(pdf));
      } finally {
        await barrier.query('rollback');
        barrier.release();
        await Promise.allSettled(pending);
        await Promise.all(handles.map((handle) => handle.pool.end()));
      }
    },
  );
});
