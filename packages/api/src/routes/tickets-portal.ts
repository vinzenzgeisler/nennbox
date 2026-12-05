import { z } from 'zod';
import type { Context } from 'hono';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';
import {
  definedTicketFields,
  ticketBody,
  ticketId,
  ticketSubject,
} from './ticket-schemas.js';

const createInput = z
  .object({
    subject: ticketSubject,
    body: ticketBody,
    entryId: ticketId.optional(),
  })
  .strict();
const replyInput = z.object({ body: ticketBody }).strict();

/** Never accepts tenant, event, group, email, author or internal visibility from a participant. */
export function registerPortalTicketRoutes(
  routes: ApiRoutesContext,
  registration: PublicRegistrationRouteDeps,
): void {
  const { app, deps, originGuard, resolvePublicContext } = routes;
  const tickets = deps.tickets;
  const portal = deps.driverPortal;
  if (!tickets || !portal) return;
  const access = async (c: Context) => {
    c.header('Cache-Control', 'private, no-store');
    const write = c.req.method !== 'GET';
    if (write && !(await originGuard.sameOrigin(c)))
      return c.json({ error: 'Not found' }, 404);
    const context = await resolvePublicContext(c.req.raw);
    if (!context) return c.json({ error: 'Not found' }, 404);
    // Organization + client budget is charged before resolving any session or resource.
    const budget = await registration.consumeRegistrationBudget(c, [
      {
        key: `driver-portal-tickets-${write ? 'write' : 'read'}:${context.organizationId}`,
        limit: write ? 12 : 60,
        windowMs: 60_000,
      },
    ]);
    if (budget.unavailable) return c.json({ error: 'Unavailable' }, 503);
    if (!budget.allowed) {
      registration.setRetryAfter(c, budget.retryAfterMs);
      return c.json({ error: 'Unavailable' }, 429);
    }
    const token = c.req
      .header('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('driver_portal_session='))
      ?.slice('driver_portal_session='.length);
    if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token))
      return c.json({ error: 'Not found' }, 404);
    // session(), unlike healthErasureSession(), rejects erasure-only credentials.
    const session = await portal.session(context, token);
    if (!session) return c.json({ error: 'Not found' }, 404);
    return { context, token, session };
  };
  app.get('/public/driver-portal/tickets', async (c) => {
    const current = await access(c);
    if (current instanceof Response) return current;
    return c.json({
      tickets: await tickets.list(current.context, {
        eventId: current.session.eventId,
        registrationGroupId: current.session.groupId,
      }),
    });
  });
  app.post('/public/driver-portal/tickets', async (c) => {
    const current = await access(c);
    if (current instanceof Response) return current;
    const input = createInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    if (
      input.data.entryId &&
      !(await portal.ownsEntry(
        current.context,
        current.token,
        input.data.entryId,
      ))
    )
      return c.json({ error: 'Not found' }, 404);
    const participantEmail = current.session.participantEmail;
    if (!participantEmail || !z.email().safeParse(participantEmail).success)
      return c.json({ error: 'Not found' }, 404);
    const ticket = await tickets.create(current.context, {
      ...definedTicketFields(input.data),
      eventId: current.session.eventId,
      registrationGroupId: current.session.groupId,
      participantEmail,
      author: 'participant',
    });
    return ticket ? c.json(ticket, 201) : c.json({ error: 'Not found' }, 404);
  });
  app.get('/public/driver-portal/tickets/:id', async (c) => {
    const current = await access(c);
    if (current instanceof Response) return current;
    const id = ticketId.safeParse(c.req.param('id'));
    if (!id.success) return c.json({ error: 'Not found' }, 404);
    const ticket = await tickets.get(current.context, id.data, {
      registrationGroupId: current.session.groupId,
      publicOnly: true,
    });
    return ticket ? c.json(ticket) : c.json({ error: 'Not found' }, 404);
  });
  app.post('/public/driver-portal/tickets/:id/messages', async (c) => {
    const current = await access(c);
    if (current instanceof Response) return current;
    const id = ticketId.safeParse(c.req.param('id'));
    const input = replyInput.safeParse(await c.req.json().catch(() => null));
    if (!id.success || !input.success)
      return c.json({ error: 'Invalid request' }, 400);
    const ticket = await tickets.reply(current.context, id.data, {
      body: input.data.body,
      author: 'participant',
      internal: false,
      registrationGroupId: current.session.groupId,
    });
    return ticket ? c.json(ticket, 201) : c.json({ error: 'Not found' }, 404);
  });
}
