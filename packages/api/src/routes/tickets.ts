import { z } from 'zod';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';
import { registerPortalTicketRoutes } from './tickets-portal.js';

import {
  definedTicketFields,
  ticketId,
  ticketBody,
  ticketSubject,
  ticketStatus,
} from './ticket-schemas.js';
const createInput = z
  .object({
    eventId: ticketId,
    registrationGroupId: ticketId.optional(),
    entryId: ticketId.optional(),
    subject: ticketSubject,
    body: ticketBody,
    participantEmail: z.email().max(254),
  })
  .strict();
const updateInput = z
  .object({
    status: ticketStatus.optional(),
    assigneeId: ticketId.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
const replyInput = z
  .object({ body: ticketBody, internal: z.boolean().optional() })
  .strict();
const filterInput = z
  .object({
    search: z.string().trim().max(200).optional(),
    assignee: z.union([ticketId, z.enum(['me', 'unassigned'])]).optional(),
    olderThanDays: z.coerce.number().int().min(1).max(365).optional(),
    sort: z.enum(['updated', 'oldest', 'created']).optional(),
    eventId: ticketId.optional(),
    registrationGroupId: ticketId.optional(),
    entryId: ticketId.optional(),
    status: ticketStatus.optional(),
  })
  .strict();

/** Ticket content is private: only explicitly granted staff roles can read it. */
export function registerTicketRoutes(
  routes: ApiRoutesContext,
  registration?: PublicRegistrationRouteDeps,
): void {
  const { app, deps, requireMember } = routes;
  const tickets = deps.tickets;
  if (!tickets) return;
  app.use('/admin/tickets', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  app.use('/admin/tickets/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  app.get('/admin/tickets/unread', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:read');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    return c.json({ count: await tickets.unreadCount(access.context) });
  });
  app.get('/admin/tickets', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:read');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const input = filterInput.safeParse(c.req.query());
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    return c.json({
      tickets: await tickets.list(
        access.context,
        definedTicketFields(input.data),
      ),
    });
  });
  app.post('/admin/tickets', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:write');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const input = createInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    const ticket = await tickets.create(access.context, {
      ...definedTicketFields(input.data),
      author: 'office',
    });
    return ticket ? c.json(ticket, 201) : c.json({ error: 'Not found' }, 404);
  });
  app.get('/admin/tickets/:id', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:read');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const id = ticketId.safeParse(c.req.param('id'));
    if (!id.success) return c.json({ error: 'Not found' }, 404);
    const ticket = await tickets.get(access.context, id.data, {});
    return ticket ? c.json(ticket) : c.json({ error: 'Not found' }, 404);
  });
  app.patch('/admin/tickets/:id', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:write');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const id = ticketId.safeParse(c.req.param('id'));
    const input = updateInput.safeParse(await c.req.json().catch(() => null));
    if (!id.success || !input.success)
      return c.json({ error: 'Invalid request' }, 400);
    const ticket = await tickets.update(
      access.context,
      id.data,
      definedTicketFields(input.data),
    );
    return ticket ? c.json(ticket) : c.json({ error: 'Not found' }, 404);
  });
  app.post('/admin/tickets/:id/messages', async (c) => {
    const access = await requireMember(c.req.raw, 'ticket:write');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const id = ticketId.safeParse(c.req.param('id'));
    const input = replyInput.safeParse(await c.req.json().catch(() => null));
    if (!id.success || !input.success)
      return c.json({ error: 'Invalid request' }, 400);
    const ticket = await tickets.reply(access.context, id.data, {
      ...definedTicketFields(input.data),
      author: 'office',
    });
    return ticket ? c.json(ticket, 201) : c.json({ error: 'Not found' }, 404);
  });
  if (registration) registerPortalTicketRoutes(routes, registration);
}
