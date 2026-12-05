import { z } from 'zod';
import type { ApiRoutesContext } from './context.js';
import { ticketId } from './ticket-schemas.js';

const messageId = z.string().min(3).max(256);
const discardInput = z.object({ messageId }).strict();
const assignInput = z.object({ messageId, ticketId }).strict();

export function registerTicketMailboxRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  const repository = deps.ticketMailbox;
  if (!repository) return;
  for (const kind of ['parked', 'assignees'] as const) {
    app.get('/admin/ticket-mailbox/' + kind, async (c) => {
      c.header('Cache-Control', 'private, no-store');
      const guard = await requireMember(c.req.raw, 'ticket:read');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      return c.json(await repository[kind](guard.context));
    });
  }
  app.post('/admin/ticket-mailbox/parked/discard', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const guard = await requireMember(c.req.raw, 'ticket:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const input = discardInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    return (await repository.discard(guard.context, input.data.messageId))
      ? c.json({ ok: true })
      : c.json({ error: 'Not found' }, 404);
  });
  app.post('/admin/ticket-mailbox/parked/assign', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const guard = await requireMember(c.req.raw, 'ticket:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const input = assignInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    return (await repository.assign(
      guard.context,
      input.data.messageId,
      input.data.ticketId,
    ))
      ? c.json({ ok: true })
      : c.json({ error: 'Not found' }, 404);
  });
}
