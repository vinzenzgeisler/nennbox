import { registerBankStatementRoutes } from './bank-statements.js';
import { registerCashDeskRoutes } from './cash-desk.js';
import { z } from 'zod';
import { PaymentTimingSettingsSchema } from '@nennbox/contracts';
import type { RequestContext } from '@nennbox/core';
import { createPaymentReceiptPdf } from '@nennbox/artifacts/pdf';
import { renderJournalCsv } from '../payments-journal-csv.js';
import type { ApiRoutesContext } from './context.js';
import { registerPaymentsAreaActionRoutes } from './payments-area-actions.js';

const uuid = z.string().uuid();
const page = (max: number) => ({
  limit: z.coerce.number().int().min(1).max(max).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
const ReceivablesQuery = z.object({
  scope: z.enum(['open', 'paid', 'all']).default('open'),
  filter: z.enum(['overdue', 'partial']).optional(),
  classId: uuid.optional(),
  method: z.enum(['transfer', 'online', 'onsite', 'none']).optional(),
  entryStatus: z.string().max(40).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['due', 'open', 'payer', 'reference']).default('due'),
  ...page(200),
});
const day = z.iso.date();
const JournalQuery = z.object({
  from: day.optional(),
  to: day.optional(),
  method: z.enum(['transfer', 'online', 'cash', 'card']).optional(),
  kind: z.enum(['payment', 'refund', 'correction']).optional(),
  ...page(200),
});
const actorOf = (ctx: RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;

/**
 * Zahlungsbereich (#285). Reading needs `payment:read`, booking and reminders `payment:write`,
 * refund decisions `payment:refund`, the journal export the admin role. Every handler is scoped
 * to the member's organization by the repository.
 */
export function registerPaymentsAreaRoutes(context: ApiRoutesContext): void {
  registerCashDeskRoutes(context);
  registerBankStatementRoutes(context);
  const { app, deps, requireMember } = context;
  const notFound = (c: { json: (b: unknown, s: 404) => Response }) =>
    c.json({ error: 'Not found' }, 404);
  const eventRoute = (
    path: string,
    handler: (
      ctx: RequestContext,
      eventId: string,
      raw: Request,
    ) => Promise<Response | unknown>,
    permission = 'payment:read',
  ) =>
    app.get(`/admin/events/:eventId/payments/${path}`, async (c) => {
      const guard = await requireMember(c.req.raw, permission);
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const eventId = c.req.param('eventId');
      if (!uuid.safeParse(eventId).success) return notFound(c);
      const result = await handler(guard.context, eventId, c.req.raw);
      if (result instanceof Response) return result;
      return result === null ? notFound(c) : c.json(result);
    });

  eventRoute('overview', (ctx, id) => deps.paymentsArea.overview(ctx, id));
  eventRoute('receivables', async (ctx, id, raw) => {
    const query = ReceivablesQuery.safeParse(
      Object.fromEntries(new URL(raw.url).searchParams),
    );
    if (!query.success)
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    return deps.paymentsArea.receivables(ctx, id, query.data);
  });
  eventRoute('journal', async (ctx, id, raw) => {
    const query = JournalQuery.safeParse(
      Object.fromEntries(new URL(raw.url).searchParams),
    );
    if (!query.success)
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    return deps.paymentsArea.journal(ctx, id, query.data);
  });
  eventRoute('refunds', (ctx, id) => deps.paymentsArea.refundQueue(ctx, id));
  eventRoute('timing', (ctx, id) => deps.paymentsArea.timing(ctx, id));

  app.put('/admin/events/:eventId/payments/timing', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    const parsed = PaymentTimingSettingsSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!uuid.safeParse(eventId).success) return notFound(c);
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const result = await deps.paymentsArea.saveTiming(
      guard.context,
      eventId,
      parsed.data,
      actorOf(guard.context),
    );
    return result
      ? c.json(result)
      : c.json({ error: 'Event not found or archived' }, 409);
  });

  app.get('/admin/events/:eventId/payments/journal.csv', async (c) => {
    // The books leave the system only through admins; the export is logged.
    const guard = await requireMember(c.req.raw, 'role:admin');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    if (!uuid.safeParse(eventId).success) return notFound(c);
    const query = JournalQuery.omit({ limit: true, offset: true }).safeParse(
      Object.fromEntries(new URL(c.req.url).searchParams),
    );
    if (!query.success) return c.json({ error: 'Invalid request' }, 400);
    const rows = [];
    for (let offset = 0; ; offset += 200) {
      const chunk = await deps.paymentsArea.journal(guard.context, eventId, {
        ...query.data,
        limit: 200,
        offset,
      });
      if (!chunk) return notFound(c);
      rows.push(...chunk.items);
      if (offset + 200 >= chunk.total) break;
    }
    await deps.paymentsArea.auditExport(
      guard.context,
      eventId,
      actorOf(guard.context),
      { rows: rows.length, ...query.data },
    );
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header(
      'Content-Disposition',
      `attachment; filename="buchungen-${eventId}.csv"`,
    );
    c.header('Cache-Control', 'private, no-store');
    return c.body(renderJournalCsv(rows));
  });

  app.get('/admin/invoices/:invoiceId/payment-detail', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!uuid.safeParse(c.req.param('invoiceId')).success) return notFound(c);
    const detail = await deps.paymentsArea.detail(
      guard.context,
      c.req.param('invoiceId'),
    );
    return detail ? c.json(detail) : notFound(c);
  });

  app.get('/admin/payments/:paymentId/receipt.pdf', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!uuid.safeParse(c.req.param('paymentId')).success) return notFound(c);
    const data = await deps.paymentsArea.receipt(
      guard.context,
      c.req.param('paymentId'),
    );
    if (!data) return notFound(c);
    const methodLabel =
      {
        manual: 'Überweisung',
        transfer: 'Überweisung',
        online: 'Online',
        cash: 'Bar',
        card: 'Karte',
      }[data.method] ?? data.method;
    const bytes = await createPaymentReceiptPdf({
      kind: data.kind,
      receiptNumber: data.receiptNumber,
      receivedAt: data.receivedAt,
      amountCents: data.amountCents,
      currency: data.currency,
      methodLabel,
      payerName: data.payerName,
      eventName: data.eventName,
      paymentReference: data.paymentReference,
      organizationName: data.organizationName,
      organizationAddress: data.organizationAddress,
      primaryColor: data.primaryColor,
    });
    c.header('Content-Type', 'application/pdf');
    c.header(
      'Content-Disposition',
      `inline; filename="beleg-${data.receiptNumber}.pdf"`,
    );
    c.header('Cache-Control', 'private, no-store');
    return c.body(bytes as unknown as ArrayBuffer);
  });

  registerPaymentsAreaActionRoutes(context);
}
