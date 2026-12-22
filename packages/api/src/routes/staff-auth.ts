import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, setCookie } from 'hono/cookie';
import {
  isStaffRequestSameOrigin,
  staffSessionCookie,
  staffSessionPolicy,
} from '@nennbox/core';
import {
  compileTrustedProxyList,
  resolveClientIdentity,
} from '../rate-limit.js';
import {
  digestStaffToken,
  staffCookieToken,
  hasStaffCookie,
  issueStaffSession,
} from '../staff-auth.js';
import type { ApiRoutesContext } from './context.js';
import { registerStaffSetupRoute } from './staff-setup.js';
import { registerStaffPasskeyRoutes } from './staff-passkeys.js';
import { registerStaffSessionRoutes } from './staff-sessions.js';
import { registerStaffStepUpRoutes } from './staff-step-up.js';
import { registerStaffPasswordRoutes } from './staff-passwords.js';
import { registerStaffProfileRoutes } from './staff-profile.js';

/** Opt-in Community routes; no account, challenge or limit details leave this boundary. */
export function registerStaffAuthRoutes(context: ApiRoutesContext): void {
  const { app, deps, ...rest } = context;
  const staff = deps.staffEmailCode;
  if (!staff) return;
  const trusted = compileTrustedProxyList(deps.config.TRUSTED_PROXIES ?? []);
  app.use('*', async (c, next) => {
    const isAuthPath =
      c.req.path.startsWith('/auth/email-code/') ||
      c.req.path.startsWith('/auth/step-up/') ||
      c.req.path === '/auth/password' ||
      c.req.path.startsWith('/auth/password/') ||
      c.req.path === '/auth/setup' ||
      c.req.path.startsWith('/auth/setup/') ||
      c.req.path === '/auth/logout' ||
      c.req.path === '/auth/profile' ||
      c.req.path.startsWith('/auth/passkeys') ||
      c.req.path.startsWith('/auth/sessions');
    if (isAuthPath) c.header('Cache-Control', 'no-store');
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
    const cookieWrite =
      hasStaffCookie(c.req.raw) &&
      !c.req.raw.headers.has('authorization') &&
      mutating;
    if (
      ((isAuthPath && mutating) || cookieWrite) &&
      !isStaffRequestSameOrigin(c.req.header('origin'), staff.canonicalOrigin)
    )
      return c.json({ error: 'Forbidden' }, 403);
    await next();
    if (hasStaffCookie(c.req.raw)) c.header('Cache-Control', 'no-store');
  });
  app.get('/auth/identity', async (c) => {
    c.header('Cache-Control', 'no-store');
    const identity = await deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    return identity
      ? c.json({ name: identity.displayName || identity.email || '' })
      : c.json({ error: 'Unauthorized' }, 401);
  });
  app.post('/auth/logout', async (c) => {
    const token = staffCookieToken(c.req.raw);
    if (token)
      await staff.sessions.revokeToken(digestStaffToken(token), staff.now());
    deleteCookie(c, staffSessionCookie.name, staffSessionCookie);
    return c.body(null, 204);
  });
  registerStaffSetupRoute({ app, deps, ...rest }, staff, trusted);
  registerStaffPasskeyRoutes({ app, deps, ...rest }, staff, trusted);
  registerStaffSessionRoutes({ app, deps, ...rest }, staff);
  registerStaffProfileRoutes({ app, deps, ...rest }, staff);
  registerStaffStepUpRoutes({ app, deps, ...rest }, staff, trusted);
  registerStaffPasswordRoutes({ app, deps, ...rest }, staff, trusted);
  app.use(
    '/auth/email-code/*',
    bodyLimit({
      maxSize: 2048,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );
  for (const action of ['request', 'redeem'] as const) {
    app.post('/auth/email-code/' + action, async (c) => {
      const rejected = () =>
        action === 'request'
          ? c.json({ status: 'accepted' }, 202)
          : c.json({ status: 'invalid_code' }, 401);
      try {
        const env = (c.env ?? {}) as {
          incoming?: { socket?: { remoteAddress?: string } };
        };
        const address = resolveClientIdentity(
          env.incoming?.socket?.remoteAddress,
          c.req.header('x-forwarded-for'),
          trusted,
        );
        if (!address)
          return c.json({ error: 'Authentication unavailable' }, 503);
        const clientKey = staff.clientKey(address);
        const budget = await staff.admission.consume(clientKey, [
          {
            key: 'staff-email-code-http:' + action,
            limit: 60,
            windowMs: 60_000,
          },
        ]);
        if (!budget.allowed) return rejected();
        if (
          !/^application\/json(?:\s*;|$)/i.test(
            c.req.header('content-type') ?? '',
          )
        )
          return rejected();
        const body: unknown = await c.req.json().catch(() => null);
        const data =
          body && typeof body === 'object' && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};
        const email = typeof data.email === 'string' ? data.email : '';
        if (action === 'request') {
          await staff.service.request({
            email,
            clientKey,
            locale: data.locale === 'en' ? 'en' : 'de',
          });
          return rejected();
        }
        const result = await staff.service.redeem({
          email,
          clientKey,
          code: typeof data.code === 'string' ? data.code : '',
        });
        if (result.status !== 'authenticated') return rejected();
        const token = await issueStaffSession(
          staff,
          result.account.id,
          c.req.header('user-agent'),
        );
        if (!token) return rejected();
        const previous = staffCookieToken(c.req.raw);
        if (previous)
          await staff.sessions.revokeToken(
            digestStaffToken(previous),
            staff.now(),
          );
        setCookie(c, staffSessionCookie.name, token, {
          ...staffSessionCookie,
          maxAge: staffSessionPolicy.absoluteTimeoutMs / 1000,
        });
        return c.body(null, 204);
      } catch {
        // Do not log addresses, codes, cookies or provider error payloads.
        return c.json({ error: 'Authentication unavailable' }, 503);
      }
    });
  }
}
