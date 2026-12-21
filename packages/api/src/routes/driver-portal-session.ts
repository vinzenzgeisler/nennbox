import { noStore } from './no-store.js';
import { participantAccessTokenPattern } from '@nennbox/contracts';
import { z } from 'zod';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';

type PortalSessionBudget = (
  c: Parameters<PublicRegistrationRouteDeps['consumeRegistrationBudget']>[0] &
    Parameters<PublicRegistrationRouteDeps['setRetryAfter']>[0],
  org: string,
  scope: string,
  limit: number,
) => Promise<429 | 503 | null>;

export const portalSessionCookieName = 'driver_portal_session';
const portalSessionTokenSchema = z
  .string()
  .regex(participantAccessTokenPattern);
export const portalSessionCookieToken = (request: Request): string | null => {
  const raw = request.headers
    .get('cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(portalSessionCookieName + '='));
  const token = raw?.slice(portalSessionCookieName.length + 1);
  return token && portalSessionTokenSchema.safeParse(token).success
    ? token
    : null;
};
/** One place for the session cookie attributes: login, sliding renewal and the clearing cookie all agree. */
export const portalSessionCookie = (
  token: string,
  maxAgeSeconds: number,
  secure: boolean,
) =>
  `${portalSessionCookieName}=${token}; HttpOnly; SameSite=Strict; Path=/public/driver-portal; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
const clearCookie =
  'driver_portal_session=; HttpOnly; SameSite=Strict; Path=/public/driver-portal; Max-Age=0';

/** Logout of the presented session cookie. */
export function registerDriverPortalSessionRoutes(
  routes: ApiRoutesContext,
  portal: DriverPortalRepository,
  cookieToken: (request: Request) => string | null,
  budget: PortalSessionBudget,
): void {
  const { app, resolvePublicContext, originGuard } = routes;
  const sameOrigin = originGuard.sameOrigin;
  app.post('/public/driver-portal/logout', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Unavailable' }, 403);
    // Drop the server-side session, not just the cookie, so a copied cookie
    // value stops working immediately.
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    if (context && token) await portal.logout(context, token);
    c.header('Set-Cookie', clearCookie);
    return c.json({ done: true });
  });
  // "Überall abmelden": kills every credential of the session's registration
  // group (mail tokens, legacy links, all sessions), not just the own cookie.
  app.post('/public/driver-portal/logout-all', async (c) => {
    noStore(c);
    if (!(await sameOrigin(c))) return c.json({ error: 'Unavailable' }, 403);
    const context = await resolvePublicContext(c.req.raw);
    const token = cookieToken(c.req.raw);
    if (!context || !token) return c.json({ done: true });
    const blocked = await budget(
      c,
      context.organizationId,
      'driver-portal-logout-all',
      6,
    );
    if (blocked) return c.json({ error: 'Unavailable' }, blocked);
    await portal.logoutAll(context, token);
    c.header('Set-Cookie', clearCookie);
    return c.json({ done: true });
  });
}
