import { z } from 'zod';
import type { Context } from 'hono';
import { createCashReportPdf } from '@nennbox/artifacts/pdf';
import type { RequestContext } from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const uuid = z.string().uuid();
const base = '/admin/events/:eventId/payments/cash';
const actorOf = (ctx: RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;

function cashFailure(c: Context, error: unknown): Response {
  const reason = error instanceof Error ? error.message : '';
  if (reason === 'not_found') return c.json({ error: 'Not found' }, 404);
  if (reason === 'forbidden') return c.json({ error: 'Forbidden' }, 403);
  if (reason === 'invalid') return c.json({ error: 'Invalid request' }, 400);
  if (['conflict', 'archived', 'closed', 'disabled'].includes(reason))
    return c.json({ error: 'Not possible', reason }, 409);
  throw error;
}

export function registerCashDeskRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  const cash = deps.paymentsArea?.cash;
  if (!cash) return;
  app.get(base, async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!uuid.safeParse(c.req.param('eventId')).success)
      return c.json({ error: 'Not found' }, 404);
    const result = await cash.list(
      guard.context,
      c.req.param('eventId'),
      actorOf(guard.context),
    );
    return result ? c.json(result) : c.json({ error: 'Not found' }, 404);
  });
  app.get(`${base}/reports`, async (c) => {
    const guard = await requireMember(c.req.raw);
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (
      !guard.context.permissions.has('payment:refund') &&
      !guard.context.permissions.has('role:admin')
    )
      return c.json({ error: 'Forbidden' }, 403);
    if (!uuid.safeParse(c.req.param('eventId')).success)
      return c.json({ error: 'Not found' }, 404);
    const result = await cash.reports(guard.context, c.req.param('eventId'));
    return result ? c.json(result) : c.json({ error: 'Not found' }, 404);
  });
  app.get(`${base}/:sessionId/report.pdf`, async (c) => {
    const guard = await requireMember(c.req.raw);
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const ctx = guard.context;
    const event = c.req.param('eventId');
    const sessionId = c.req.param('sessionId');
    if (!uuid.safeParse(event).success || !uuid.safeParse(sessionId).success)
      return c.json({ error: 'Not found' }, 404);
    const allReports =
      ctx.permissions.has('payment:refund') ||
      ctx.permissions.has('role:admin');
    if (!allReports && !ctx.permissions.has('payment:write'))
      return c.json({ error: 'Forbidden' }, 403);
    const result = allReports
      ? await cash.reports(ctx, event)
      : await cash.list(ctx, event, actorOf(ctx));
    const session = result?.sessions.find(
      (item) => item.id === sessionId && item.closedAt,
    );
    if (!session) return c.json({ error: 'Not found' }, 404);
    const overview = await deps.paymentsArea.overview(ctx, event);
    if (!overview) return c.json({ error: 'Not found' }, 404);
    const bytes = await createCashReportPdf({
      session,
      eventId: event,
      currency: overview.currency,
    });
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': 'attachment; filename="Kassenabschluss.pdf"',
        'cache-control': 'private, no-store',
      },
    });
  });
  const open = z
    .object({
      label: z.string().trim().min(1).max(80),
      openingCashCents: z.number().int().min(0).max(2147483647).default(0),
    })
    .strict();
  const book = z
    .object({
      invoiceId: uuid,
      method: z.enum(['cash', 'card']),
      expectedOpenCents: z.number().int().positive().max(2147483647),
    })
    .strict();
  const close = z
    .object({ countedCashCents: z.number().int().min(0).max(2147483647) })
    .strict();
  app.post(base, async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const event = c.req.param('eventId')!;
    if (!uuid.safeParse(event).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = open.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const ctx = guard.context;
    try {
      const result = await cash.open(
        ctx,
        event,
        actorOf(ctx),
        parsed.data.label,
        parsed.data.openingCashCents,
      );
      return c.json(result, 201);
    } catch (error) {
      return cashFailure(c, error);
    }
  });
  app.post(`${base}/:sessionId/book`, async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const event = c.req.param('eventId')!;
    const session = c.req.param('sessionId') ?? '';
    if (!uuid.safeParse(event).success || !uuid.safeParse(session).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = book.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const ctx = guard.context;
    try {
      const result = await cash.book(
        ctx,
        event,
        session,
        actorOf(ctx),
        parsed.data,
      );
      return c.json(result, 201);
    } catch (error) {
      return cashFailure(c, error);
    }
  });
  app.post(`${base}/:sessionId/close`, async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const event = c.req.param('eventId')!;
    const session = c.req.param('sessionId') ?? '';
    if (!uuid.safeParse(event).success || !uuid.safeParse(session).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = close.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const ctx = guard.context;
    try {
      const result = await cash.close(
        ctx,
        event,
        session,
        actorOf(ctx),
        parsed.data.countedCashCents,
      );
      return c.json(result, 200);
    } catch (error) {
      return cashFailure(c, error);
    }
  });
}
