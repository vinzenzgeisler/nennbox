import { bodyLimit } from 'hono/body-limit';
import type { StaffEmailCodeHttp } from '../staff-auth.js';
import { staffCookieToken } from '../staff-auth.js';
import type { ApiRoutesContext } from './context.js';

/** No account ID is accepted from the browser; built-in session ownership only. */
export function registerStaffProfileRoutes(
  { app, deps }: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
): void {
  const profile = staff.profile;
  if (!profile) return;
  app.use(
    '/auth/profile',
    bodyLimit({
      maxSize: 2048,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );
  app.on(['GET', 'PATCH'], '/auth/profile', async (c) => {
    const identity = await deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    if (
      !staffCookieToken(c.req.raw) ||
      c.req.raw.headers.has('authorization') ||
      identity?.issuer !== 'nennbox'
    )
      return c.json({ error: 'Unauthorized' }, 401);
    try {
      let account;
      if (c.req.method === 'PATCH') {
        if (
          !/^application\/json(?:\s*;|$)/i.test(
            c.req.header('content-type') ?? '',
          )
        )
          return c.json({ error: 'Expected JSON' }, 415);
        const body: unknown = await c.req.json().catch(() => null);
        if (!body || typeof body !== 'object' || Array.isArray(body))
          return c.json({ error: 'Invalid profile' }, 400);
        const data = body as Record<string, unknown>;
        if (
          Object.keys(data).some(
            (key) => !['displayName', 'locale'].includes(key),
          ) ||
          typeof data.displayName !== 'string' ||
          !data.displayName.trim() ||
          data.displayName.trim().length > 120 ||
          Array.from(data.displayName).some(
            (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
          ) ||
          (data.locale !== 'de' && data.locale !== 'en')
        )
          return c.json({ error: 'Invalid profile' }, 400);
        account = await profile.updateProfile(identity.subject, {
          displayName: data.displayName.trim(),
          locale: data.locale,
        });
      } else account = await profile.getProfile(identity.subject);
      if (!account) return c.json({ error: 'Unauthorized' }, 401);
      return c.json({
        displayName: account.displayName,
        locale: account.locale,
      });
    } catch {
      return c.json({ error: 'Profile unavailable' }, 503);
    }
  });
}
