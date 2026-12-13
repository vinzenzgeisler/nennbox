import { randomBytes } from 'node:crypto';
import { previewMailboxUrl, readPreviewMail } from '../preview-mailbox.js';
import type { ApiRoutesContext } from './context.js';

/** Developer-only capability tickets, bound to server-observed mail requests. */
export function registerPreviewMailboxRoutes({
  app,
  deps,
  originGuard,
}: ApiRoutesContext) {
  const origin = previewMailboxUrl(deps.config, deps.config.deploymentMode);
  if (!origin) return;
  const tickets = new Map<
    string,
    {
      email: string;
      since: number;
      kind: 'code' | 'link';
      eventSlug?: string;
    }
  >();
  app.use('*', async (c, next) => {
    const kind =
      c.req.path === '/auth/email-code/request'
        ? 'code'
        : c.req.path === '/public/driver-portal/request'
          ? 'link'
          : null;
    if (c.req.method !== 'POST' || !kind) return next();
    const since = Date.now();
    const body = await c.req.raw
      .clone()
      .json()
      .catch(() => null);
    await next();
    if (!c.res.ok || !body || typeof body.email !== 'string') return;
    for (const [key, value] of tickets)
      if (value.since < Date.now() - 120_000) tickets.delete(key);
    if (tickets.size >= 1000) return;
    const ticket = randomBytes(24).toString('base64url');
    tickets.set(ticket, {
      email: body.email.trim().toLowerCase(),
      since,
      kind,
      ...(kind === 'link' ? { eventSlug: body.eventSlug } : {}),
    });
    c.header('X-Nennbox-Preview-Request', ticket);
    c.header('Cache-Control', 'no-store');
  });
  app.post('/public/preview-mailbox', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!(await originGuard.sameOrigin(c))) return c.json({}, 403);
    const body = await c.req.json().catch(() => null);
    const request =
      typeof body?.ticket === 'string' ? tickets.get(body.ticket) : undefined;
    if (!request || request.since < Date.now() - 120_000)
      return c.json({}, 404);
    try {
      return c.json((await readPreviewMail(origin, request)) ?? {});
    } catch {
      // Provider bodies can contain secrets; never log them.
      return c.json({}, 503);
    }
  });
}
