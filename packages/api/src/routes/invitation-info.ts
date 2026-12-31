import { z } from 'zod';
import { bodyLimit } from 'hono/body-limit';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';

/** Token stays in the POST body, never in URLs, access logs or cache keys. */
export function registerInvitationInfoRoute(
  { app, deps, resolvePublicContext }: ApiRoutesContext,
  registration?: PublicRegistrationRouteDeps,
): void {
  app.use('/public/team-invitations/info', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    c.header('Referrer-Policy', 'no-referrer');
    await next();
  });
  app.use(
    '/public/team-invitations/info',
    bodyLimit({
      maxSize: 1024,
      onError: (c) => c.json({ error: 'Invitation unavailable' }, 404),
    }),
  );
  app.post('/public/team-invitations/info', async (c) => {
    const unavailable = () => c.json({ error: 'Invitation unavailable' }, 404);
    const context = await resolvePublicContext(c.req.raw);
    if (!context || !deps.team || !registration) return unavailable();
    const budget = await registration.consumeRegistrationBudget(c, [
      {
        key: 'invitation-info:' + context.organizationId,
        limit: 30,
        windowMs: 60_000,
      },
    ]);
    if (budget.unavailable) return c.json({ error: 'Unavailable' }, 503);
    if (!budget.allowed) {
      registration.setRetryAfter(c, budget.retryAfterMs);
      return c.json({ error: 'Unavailable' }, 429);
    }
    const parsed = z
      .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return unavailable();
    try {
      const info = await deps.team.lookup(context, parsed.data.token);
      if (!info) return unavailable();
      let logoUrl: string | null =
        deps.runtimeBootstrap?.branding?.logoUrl ?? null;
      if (info.logoObjectId && deps.objectStorage) {
        const object = await deps.objectStorage
          .get(context.organizationId, info.logoObjectId)
          .catch(() => null);
        if (
          object &&
          ['image/png', 'image/jpeg', 'image/webp'].includes(
            object.ref.contentType,
          ) &&
          object.body.byteLength <= 1024 * 1024
        )
          logoUrl =
            'data:' +
            object.ref.contentType +
            ';base64,' +
            Buffer.from(object.body).toString('base64');
      }
      // Explicit allowlist: no address, recipient, IDs or internal configuration; event names only for event-scoped invitations.
      return c.json({
        organizationName: info.organizationName,
        role: info.role,
        invitedBy: info.invitedBy,
        logoUrl,
        eventNames: info.eventNames,
      });
    } catch {
      return unavailable();
    }
  });
}
