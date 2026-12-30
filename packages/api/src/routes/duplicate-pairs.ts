import { z } from 'zod';
import type { ApiRoutesContext } from './context.js';
const pairParams = z.object({
  eventId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
  left: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
  right: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
});
export function registerDuplicatePairRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  const path = '/admin/events/:eventId/duplicate-pairs/:left/:right';
  app.get(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const params = pairParams.safeParse(c.req.param());
    if (!params.success) return c.json({ error: 'Invalid request' }, 400);
    const { eventId, left, right } = params.data;
    if (left === right) return c.json({ error: 'Not found' }, 404);
    const pair = await Promise.all(
      [left, right].map((id) => deps.entries.getById(guard.context, id)),
    );
    if (
      pair.some(
        (entry) =>
          !entry ||
          entry.eventId !== eventId ||
          entry.organizationId !== guard.context.organizationId,
      )
    )
      return c.json({ error: 'Not found' }, 404);
    const messageCounts = await deps.duplicatePairs.messageCounts(
      guard.context,
      eventId,
      [left, right],
    );
    return c.json({ entries: pair, messageCounts });
  });
  app.post(path + '/dismiss', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:inspect');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const params = pairParams.safeParse(c.req.param());
    if (!params.success) return c.json({ error: 'Invalid request' }, 400);
    const { eventId, left, right } = params.data;
    const ctx = guard.context;
    const actor = ctx.subject
      ? ctx.subject.issuer + '|' + ctx.subject.subject
      : ctx.correlationId;
    const saved = await deps.duplicatePairs.dismiss(
      ctx,
      eventId,
      left,
      right,
      actor,
    );
    return saved
      ? c.json({ dismissed: true })
      : c.json({ error: 'Not found' }, 404);
  });
}
