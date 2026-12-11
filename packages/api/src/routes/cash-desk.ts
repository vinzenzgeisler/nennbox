import { z } from 'zod';
import { createCashReportPdf } from '@nennbox/artifacts/pdf';
import type { ApiRoutesContext } from './context.js';

const uuid = z.string().uuid();
const base = '/admin/events/:eventId/payments/cash';
const actorOf = (ctx: import('@nennbox/core').RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;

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
  for (const action of ['open', 'book', 'close'] as const) {
    app.post(
      action === 'open' ? base : `${base}/:sessionId/${action}`,
      async (c) => {
        const guard = await requireMember(c.req.raw, 'payment:write');
        if (!guard.ok) return c.json({ error: guard.error }, guard.status);
        const event = c.req.param('eventId')!;
        const session = c.req.param('sessionId') ?? '';
        if (
          !uuid.safeParse(event).success ||
          (action !== 'open' && !uuid.safeParse(session).success)
        )
          return c.json({ error: 'Not found' }, 404);
        const body: unknown = await c.req.json().catch(() => null);
        const schema =
          action === 'open' ? open : action === 'book' ? book : close;
        if (!schema.safeParse(body).success)
          return c.json({ error: 'Invalid request' }, 400);
        const ctx = guard.context;
        try {
          const result =
            action === 'open'
              ? await cash.open(
                  ctx,
                  event,
                  actorOf(ctx),
                  open.parse(body).label,
                  open.parse(body).openingCashCents,
                )
              : action === 'book'
                ? await cash.book(
                    ctx,
                    event,
                    session,
                    actorOf(ctx),
                    book.parse(body),
                  )
                : await cash.close(
                    ctx,
                    event,
                    session,
                    actorOf(ctx),
                    close.parse(body).countedCashCents,
                  );
          return c.json(result, action === 'close' ? 200 : 201);
        } catch (error) {
          const reason = error instanceof Error ? error.message : '';
          if (reason === 'not_found')
            return c.json({ error: 'Not found' }, 404);
          if (reason === 'forbidden')
            return c.json({ error: 'Forbidden' }, 403);
          if (reason === 'invalid')
            return c.json({ error: 'Invalid request' }, 400);
          if (['conflict', 'archived', 'closed', 'disabled'].includes(reason))
            return c.json({ error: 'Not possible', reason }, 409);
          throw error;
        }
      },
    );
  }
}
