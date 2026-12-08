import { z } from 'zod';
import {
  BookPaymentRequestSchema,
  BulkActionRequestSchema,
  type BulkActionResult,
} from '@nennbox/contracts';
import {
  recordInvoicePayment,
  resolveCanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const uuid = z.string().uuid();
const day = z.iso.date();
const Reason = z.string().trim().min(1).max(1000);
const actorOf = (ctx: RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;

/** Actions of the payment area: reminders, cancel, booking, bulk and refund decisions (#285). */
export function registerPaymentsAreaActionRoutes(
  context: ApiRoutesContext,
): void {
  const { app, deps, requireMember } = context;
  const notFound = (c: { json: (b: unknown, s: 404) => Response }) =>
    c.json({ error: 'Not found' }, 404);
  const originOf = async (ctx: RequestContext) =>
    deps.canonicalOrigin
      ? await resolveCanonicalOrigin(deps.canonicalOrigin, ctx)
      : null;

  app.post('/admin/invoices/:invoiceId/reminders', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!uuid.safeParse(c.req.param('invoiceId')).success) return notFound(c);
    const result = await deps.paymentsArea.remind(
      guard.context,
      c.req.param('invoiceId'),
      actorOf(guard.context),
      await originOf(guard.context),
    );
    return result.status === 'queued'
      ? c.json(result, 201)
      : c.json({ error: 'Not possible', reason: result.reason }, 409);
  });

  app.post('/admin/invoices/:invoiceId/cancel', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = z
      .object({ reason: Reason })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success || !uuid.safeParse(c.req.param('invoiceId')).success)
      return c.json({ error: 'Invalid request' }, 400);
    const result = await deps.paymentsArea.cancelInvoice(
      guard.context,
      c.req.param('invoiceId'),
      parsed.data.reason,
      actorOf(guard.context),
    );
    if (result.ok) return c.json({ ok: true });
    return result.reason === 'not_found'
      ? notFound(c)
      : c.json({ error: 'Not possible', reason: result.reason }, 409);
  });

  const bookOne = async (
    ctx: RequestContext,
    invoiceId: string,
    input: {
      amountCents: number;
      reason: string;
      method?: 'transfer' | 'cash' | 'card' | undefined;
      receivedOn?: string | undefined;
    },
  ) =>
    recordInvoicePayment(
      ctx,
      invoiceId,
      input.amountCents,
      actorOf(ctx),
      input.reason,
      { payments: deps.payments },
      { method: input.method, receivedOn: input.receivedOn },
    );

  app.post('/admin/events/:eventId/payments/bulk', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = BulkActionRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success || !uuid.safeParse(c.req.param('eventId')).success)
      return c.json({ error: 'Invalid request' }, 400);
    const ctx = guard.context;
    const origin = await originOf(ctx);
    const results: BulkActionResult['results'] = [];
    for (const invoiceId of parsed.data.invoiceIds) {
      try {
        const detail = await deps.paymentsArea.detail(ctx, invoiceId);
        if (!detail || detail.receivable.eventId !== c.req.param('eventId')) {
          results.push({ invoiceId, outcome: 'skipped', detail: 'not_found' });
        } else if (parsed.data.action === 'remind') {
          const sent = await deps.paymentsArea.remind(
            ctx,
            invoiceId,
            actorOf(ctx),
            origin,
          );
          results.push(
            sent.status === 'queued'
              ? { invoiceId, outcome: 'done' }
              : { invoiceId, outcome: 'skipped', detail: sent.reason },
          );
        } else if (detail.receivable.openCents <= 0) {
          results.push({ invoiceId, outcome: 'skipped', detail: 'not_open' });
        } else {
          // Bulk booking settles the open balance in full; part payments are booked one by one.
          await bookOne(ctx, invoiceId, {
            amountCents: detail.receivable.openCents,
            reason: parsed.data.reason,
            method: parsed.data.method,
          });
          results.push({ invoiceId, outcome: 'done' });
        }
      } catch {
        results.push({ invoiceId, outcome: 'failed' });
      }
    }
    return c.json({ results });
  });

  app.post('/admin/invoices/:invoiceId/book', async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = BookPaymentRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success || !uuid.safeParse(c.req.param('invoiceId')).success)
      return c.json({ error: 'Invalid request' }, 400);
    if (
      parsed.data.receivedOn &&
      parsed.data.receivedOn > new Date().toISOString().slice(0, 10)
    )
      return c.json({ error: 'Invalid request' }, 400);
    try {
      const result = await bookOne(
        guard.context,
        c.req.param('invoiceId'),
        parsed.data,
      );
      return result ? c.json(result, 201) : notFound(c);
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid payment')
        return c.json({ error: 'Invalid payment' }, 400);
      if (error instanceof Error && error.message === 'Forbidden')
        return c.json({ error: 'Forbidden' }, 403);
      throw error;
    }
  });

  const intentRoute = (
    action: 'reopen' | 'adjust' | 'manual',
    schema: z.ZodType<Record<string, unknown>>,
  ) =>
    app.post(`/admin/payment-refund-intents/:intentId/${action}`, async (c) => {
      const guard = await requireMember(c.req.raw, 'payment:refund');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const parsed = schema.safeParse(
        (await c.req.json().catch(() => ({}))) ?? {},
      );
      if (!parsed.success || !uuid.safeParse(c.req.param('intentId')).success)
        return c.json({ error: 'Invalid request' }, 400);
      const ctx = guard.context;
      const intentId = c.req.param('intentId');
      const actor = actorOf(ctx);
      const body = parsed.data as {
        percent: number;
        reason: string;
        amountCents: number;
        refundedOn?: string;
      };
      const result =
        action === 'reopen'
          ? await deps.paymentsArea.reopenRefund(ctx, intentId)
          : action === 'adjust'
            ? await deps.paymentsArea.adjustRefund(ctx, {
                intentId,
                percent: body.percent,
                reason: body.reason,
                actor,
              })
            : await deps.paymentsArea.markRefundManual(ctx, {
                intentId,
                amountCents: body.amountCents,
                reason: body.reason,
                actor,
                refundedOn: body.refundedOn,
              });
      if (result.ok) return c.json({ ok: true });
      return result.reason === 'not_found'
        ? notFound(c)
        : c.json({ error: 'Not possible', reason: result.reason }, 409);
    });
  intentRoute('reopen', z.object({}).strict());
  intentRoute(
    'adjust',
    z
      .object({ percent: z.number().int().min(0).max(100), reason: Reason })
      .strict(),
  );
  intentRoute(
    'manual',
    z
      .object({
        amountCents: z.number().int().positive().max(2147483647),
        reason: Reason,
        refundedOn: day.optional(),
      })
      .strict(),
  );
}
