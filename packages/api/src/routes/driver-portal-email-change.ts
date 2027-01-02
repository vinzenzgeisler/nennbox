import { ParticipantLocaleSchema } from '@nennbox/contracts';
import { z } from 'zod';
import { noStore } from './no-store.js';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { portalSessionCookie } from './driver-portal-session.js';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';

type Budget = (
  c: Parameters<PublicRegistrationRouteDeps['consumeRegistrationBudget']>[0] &
    Parameters<PublicRegistrationRouteDeps['setRetryAfter']>[0],
  org: string,
  scope: string,
  limit: number,
) => Promise<429 | 503 | null>;

/** No collision, rate-limit or delivery state is exposed to the caller. */
export function registerDriverPortalEmailChangeRoutes(
  routes: ApiRoutesContext,
  portal: DriverPortalRepository,
  cookieToken: (request: Request) => string | null,
  budget: Budget,
) {
  const { app, resolvePublicContext, originGuard } = routes;
  app.post('/public/driver-portal/email-change/request', async (c) => {
    noStore(c);
    if (!(await originGuard.sameOrigin(c))) return c.json({ sent: true });
    const ctx = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const parsed = z
      .object({
        email: z.string().trim().email().max(254),
        locale: ParticipantLocaleSchema.default('de'),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!ctx || !token || !parsed.success) return c.json({ sent: true });
    if (
      await budget(
        c,
        ctx.organizationId,
        'driver-portal-email-change-request',
        12,
      )
    )
      return c.json({ sent: true });
    const result = await portal.requestEmailChange(
      ctx,
      token,
      parsed.data.email,
      parsed.data.locale,
    );
    if (result === 'step_up_required')
      return c.json({ error: 'step_up_required' }, 403);
    return c.json({ sent: true });
  });
  app.post('/public/driver-portal/email-change/confirm', async (c) => {
    noStore(c);
    if (!(await originGuard.sameOrigin(c))) return c.json({ confirmed: false });
    const ctx = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    const parsed = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!ctx || !token || !parsed.success) return c.json({ confirmed: false });
    if (
      await budget(
        c,
        ctx.organizationId,
        'driver-portal-email-change-confirm',
        20,
      )
    )
      return c.json({ confirmed: false });
    const result = await portal.confirmEmailChange(
      ctx,
      token,
      parsed.data.code,
    );
    if (result === 'step_up_required')
      return c.json({ error: 'step_up_required' }, 403);
    if (result)
      c.header(
        'Set-Cookie',
        portalSessionCookie('', 0, await originGuard.isSecure(c)),
      );
    return c.json({ confirmed: result });
  });
}
