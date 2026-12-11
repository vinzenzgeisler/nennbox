import type { ApiRoutesContext } from './context.js';
import { z } from 'zod';
import {
  decodeBankCsv, matchBankTransactions, parseBankCsv, parseCamt053, validateCsvMapping,
  recordInvoicePayment,
  correctInvoicePayment,
  updatePaymentRecipient,
} from '@racepilot/core';

export function registerPaymentsRoutes(context: ApiRoutesContext): void {
  const { app, deps, requireMember } = context;
  app.get('/admin/organization/payment-recipient', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const recipient = await deps.paymentRecipients.get(context);
    return c.json({ recipient });
  });
  app.put('/admin/organization/payment-recipient', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = z
      .object({
        accountName: z.string().trim().min(1).max(70),
        address: z.string().max(1000).nullable().optional(),
        iban: z.string().min(15).max(34),
        bic: z.string().max(11).nullable().optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    try {
      return c.json({
        recipient: await updatePaymentRecipient(
          context,
          {
            accountName: parsed.data.accountName,
            address: parsed.data.address ?? null,
            iban: parsed.data.iban,
            ...(parsed.data.bic !== undefined ? { bic: parsed.data.bic } : {}),
          },
          { recipients: deps.paymentRecipients },
        ),
      });
    } catch {
      return c.json({ error: 'Invalid payment recipient' }, 400);
    }
  });
  app.delete('/admin/organization/payment-recipient', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!deps.paymentRecipients.delete)
      return c.json({ error: 'Unavailable' }, 503);
    await deps.paymentRecipients.delete(guard.context);
    return c.json({ recipient: null });
  });
  app.post('/admin/invoices/:invoiceId/payments', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = z
      .object({
        amountCents: z.number().int().positive(),
        reason: z.string().trim().min(1).max(1000),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    try {
      const result = await recordInvoicePayment(
        context,
        c.req.param('invoiceId'),
        parsed.data.amountCents,
        context.subject
          ? `${context.subject.issuer}#${context.subject.subject}`
          : context.correlationId,
        parsed.data.reason,
        { payments: deps.payments },
      );
      return result ? c.json(result, 201) : c.json({ error: 'Not found' }, 404);
    } catch {
      return c.json({ error: 'Forbidden or invalid payment' }, 403);
    }
  });
  app.get('/admin/events/:eventId/payment-reconciliation/candidates', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    return c.json({ candidates: await deps.paymentReconciliation.candidates(guard.context, c.req.param('eventId')) });
  });
  app.get('/admin/events/:eventId/payment-reconciliation', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    return c.json({ bookings: await deps.paymentReconciliation.list(guard.context, c.req.param('eventId')) });
  });
  app.get('/admin/organization/payment-csv-mapping', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    return c.json({ mapping: await deps.paymentReconciliation.getCsvMapping(guard.context) });
  });
  app.put('/admin/organization/payment-csv-mapping', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = z.object({ date: z.string().min(1).max(80), amount: z.string().min(1).max(80), reference: z.string().min(1).max(80), payerName: z.string().max(80).optional(), account: z.string().max(80).optional(), currency: z.string().max(80).optional(), delimiter: z.enum([',', ';', '\t']).optional(), dateFormat: z.enum(['auto', 'dd.MM.yyyy', 'yyyy-MM-dd', 'dd/MM/yyyy']).optional(), decimalSeparator: z.enum([',', '.']).optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const data = parsed.data;
    const mapping: import('@racepilot/core').CsvColumnMapping = { date: data.date, amount: data.amount, reference: data.reference, ...(data.payerName ? { payerName: data.payerName } : {}), ...(data.account ? { account: data.account } : {}), ...(data.currency ? { currency: data.currency } : {}), ...(data.delimiter ? { delimiter: data.delimiter } : {}), ...(data.dateFormat ? { dateFormat: data.dateFormat } : {}), ...(data.decimalSeparator ? { decimalSeparator: data.decimalSeparator } : {}) };
    try { return c.json({ mapping: await deps.paymentReconciliation.setCsvMapping(guard.context, validateCsvMapping(mapping)) }); }
    catch { return c.json({ error: 'Invalid CSV mapping' }, 400); }
  });
  app.post('/admin/events/:eventId/payment-reconciliation/imports', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = z.object({ format: z.enum(['camt053', 'csv']), content: z.string().min(1).max(6_000_000), encoding: z.enum(['utf-8', 'latin1']).optional() }).strict().safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    try {
      const content = parsed.data.encoding === 'latin1' ? decodeBankCsv(Buffer.from(parsed.data.content, 'base64'), 'latin1') : parsed.data.content;
      let transactions: import('@racepilot/core').BankTransaction[];
      if (parsed.data.format === 'camt053') transactions = parseCamt053(content);
      else {
        const mapping = await deps.paymentReconciliation.getCsvMapping(guard.context);
        if (!mapping) throw new Error('CSV-Spaltenzuordnung fehlt');
        transactions = parseBankCsv(content, mapping);
      }
      const candidates = await deps.paymentReconciliation.candidates(guard.context, c.req.param('eventId'));
      const matches = matchBankTransactions(transactions, candidates);
      const result = await deps.paymentReconciliation.saveImport(guard.context, c.req.param('eventId'), parsed.data.format, transactions.map((transaction, index) => ({ transaction, match: matches[index]! })));
      return c.json(result, 201);
    } catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Import fehlgeschlagen' }, 400); }
  });
  app.patch('/admin/payment-reconciliation/bookings/:bookingId/assignment', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = z.object({ entryId: z.string().uuid().nullable(), registrationGroupId: z.string().uuid().nullable() }).strict().refine((v) => Boolean(v.entryId) === Boolean(v.registrationGroupId)).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const result = await deps.paymentReconciliation.setAssignment(guard.context, c.req.param('bookingId'), parsed.data.entryId, parsed.data.registrationGroupId);
    return result ? c.json({ booking: result }) : c.json({ error: 'Not found' }, 404);
  });
  app.post('/admin/payment-reconciliation/bookings/:bookingId/confirm', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const bookingId = c.req.param('bookingId');
    const [booking] = (await deps.paymentReconciliation.list(guard.context, c.req.query('eventId') ?? '')).filter((item) => item.id === bookingId);
    if (!booking || !booking.entryId || !booking.registrationGroupId || booking.state !== 'pending') return c.json({ error: 'Not confirmable' }, 409);
    const invoiceId = await deps.paymentReconciliation.invoiceForBooking(guard.context, bookingId);
    if (!invoiceId) return c.json({ error: 'Invoice not found' }, 404);
    const result = await recordInvoicePayment(guard.context, invoiceId, Math.abs(booking.amountCents), guard.context.subject ? `${guard.context.subject.issuer}#${guard.context.subject.subject}` : guard.context.correlationId, `Zahlung aus Kontoauszug ${booking.bookingDate} (${booking.bookingHash.slice(0, 12)})`, { payments: deps.payments });
    if (!result) return c.json({ error: 'Invoice not found' }, 404);
    const updated = await deps.paymentReconciliation.setState(guard.context, bookingId, 'confirmed');
    return updated ? c.json({ booking: updated, payment: result }, 201) : c.json({ error: 'Already processed' }, 409);
  });
  app.post('/admin/payment-reconciliation/bookings/:bookingId/ignore', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const result = await deps.paymentReconciliation.setState(guard.context, c.req.param('bookingId'), 'ignored');
    return result ? c.json({ booking: result }) : c.json({ error: 'Not found' }, 404);
  });
  app.post('/admin/payments/:paymentId/corrections', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = z
      .object({ reason: z.string().trim().min(1).max(1000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    try {
      const result = await correctInvoicePayment(
        context,
        c.req.param('paymentId'),
        context.subject
          ? `${context.subject.issuer}#${context.subject.subject}`
          : context.correlationId,
        parsed.data.reason,
        { payments: deps.payments },
      );
      return result ? c.json(result, 201) : c.json({ error: 'Not found' }, 404);
    } catch {
      return c.json({ error: 'Forbidden or invalid correction' }, 403);
    }
  });
}
