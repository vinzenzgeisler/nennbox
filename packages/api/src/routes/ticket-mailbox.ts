import type { ApiRoutesContext } from './context.js';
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
}
