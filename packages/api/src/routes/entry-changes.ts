import { z } from 'zod';
import {
  EntryChangeDecisionRequest,
  EntryChangeStatusSchema,
} from '@nennbox/contracts';
import type { ApiRoutesContext } from './context.js';

/**
 * The office's side of change requests: what is waiting, and the decision.
 * Reading needs `entry:read`, deciding needs `entry:write`; the organization comes from the
 * verified request context, never from the path.
 */
export function registerEntryChangeRoutes(routes: ApiRoutesContext): void {
  const { app, deps, requireMember } = routes;
  app.get('/admin/events/:eventId/entry-changes', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = z.string().uuid().safeParse(c.req.param('eventId'));
    const status = c.req.query('status');
    const parsedStatus = status
      ? EntryChangeStatusSchema.safeParse(status)
      : null;
    if (!eventId.success || (parsedStatus && !parsedStatus.success))
      return c.json({ error: 'Invalid request' }, 400);
    return c.json({
      items: await deps.entryChanges.list(guard.context, {
        eventId: eventId.data,
        ...(parsedStatus?.success ? { status: parsedStatus.data } : {}),
      }),
    });
  });
  app.get('/admin/events/:eventId/entry-changes/summary', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = z.string().uuid().safeParse(c.req.param('eventId'));
    if (!eventId.success) return c.json({ error: 'Invalid request' }, 400);
    return c.json({
      items: await deps.entryChanges.pendingCounts(guard.context, eventId.data),
    });
  });
  app.get('/admin/entries/:entryId/changes', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
    if (!entryId.success) return c.json({ error: 'Invalid request' }, 400);
    return c.json({
      items: await deps.entryChanges.list(guard.context, {
        entryId: entryId.data,
      }),
    });
  });
  app.post('/admin/entry-changes/:changeId/decision', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const changeId = z.string().uuid().safeParse(c.req.param('changeId'));
    const parsed = EntryChangeDecisionRequest.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!changeId.success || !parsed.success)
      return c.json({ error: 'Invalid request' }, 400);
    const context = guard.context;
    const actor = context.subject
      ? `${context.subject.issuer}|${context.subject.subject}`
      : context.correlationId;
    const outcome = await deps.entryChanges.decide(
      context,
      changeId.data,
      {
        accept: parsed.data.decision === 'accept',
        reason: parsed.data.reason,
      },
      actor,
    );
    if (outcome.result === 'not_found')
      return c.json({ error: 'Not found' }, 404);
    if (outcome.result !== 'decided')
      return c.json({ error: outcome.result }, 409);
    return c.json({ change: outcome.change });
  });
}
