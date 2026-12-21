import { randomBytes } from 'node:crypto';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import {
  isAcceptableStaffPassword,
  normalizeTeamEmail,
  staffPasswordPolicy,
  staffSessionCookie,
  staffSessionPolicy,
} from '@nennbox/core';
import { resolveClientIdentity } from '../rate-limit.js';
import {
  digestStaffToken,
  staffCookieToken,
  type StaffEmailCodeHttp,
} from '../staff-auth.js';
import type { ApiRoutesContext } from './context.js';

function normalizedEmail(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512) return '';
  try {
    return normalizeTeamEmail(value);
  } catch {
    return '';
  }
}

/** No account-existence signal in sign-in, reset or admission-limit responses. */
export function registerStaffPasswordRoutes(
  context: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
  trusted: Parameters<typeof resolveClientIdentity>[2],
) {
  const passwords = staff.passwords;
  if (!passwords) return;
  const { app } = context;
  const invalid = (c: Context) =>
    c.json({ status: 'invalid_credentials' }, 401);
  const resetInvalid = (c: Context) => c.json({ status: 'invalid_code' }, 401);
  const unavailable = (c: Context) =>
    c.json({ error: 'Authentication unavailable' }, 503);

  const account = async (c: Context) => {
    if (!staffCookieToken(c.req.raw) || c.req.raw.headers.has('authorization'))
      return null;
    const identity = await context.deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    return identity?.issuer === 'nennbox' ? identity : null;
  };
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    if (
      !/^application\/json(?:\s*;|$)/i.test(c.req.header('content-type') ?? '')
    )
      return {};
    const value: unknown = await c.req.json().catch(() => null);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  };
  const admitted = async (c: Context, email: string, action: string) => {
    const env = (c.env ?? {}) as {
      incoming?: { socket?: { remoteAddress?: string } };
    };
    const address = resolveClientIdentity(
      env.incoming?.socket?.remoteAddress,
      c.req.header('x-forwarded-for'),
      trusted,
    );
    if (!address) return null;
    const policy = staffPasswordPolicy;
    const ip = await staff.admission.consume(staff.clientKey(address), [
      {
        key: 'staff-password-ip:' + action,
        limit: policy.ipAttempts,
        windowMs: policy.windowMs,
      },
    ]);
    const owner = await staff.admission.consume(
      digestStaffToken('staff-password-email\0' + email),
      [
        {
          key: 'staff-password-account:' + action,
          limit: policy.accountAttempts,
          windowMs: policy.windowMs,
        },
      ],
    );
    return {
      allowed: ip.allowed && owner.allowed,
      clientKey: staff.clientKey(address),
    };
  };
  const cookie = (c: Context, token: string) =>
    setCookie(c, staffSessionCookie.name, token, {
      ...staffSessionCookie,
      maxAge: staffSessionPolicy.absoluteTimeoutMs / 1000,
    });

  app.use(
    '/auth/password/*',
    bodyLimit({
      maxSize: 8192,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );
  app.use(
    '/auth/password',
    bodyLimit({
      maxSize: 8192,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );

  app.get('/auth/password', async (c) => {
    const identity = await account(c);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    return c.json({
      configured: await passwords.store.configured(identity.subject),
    });
  });

  app.post('/auth/password/sign-in', async (c) => {
    try {
      const data = await body(c);
      const email = normalizedEmail(data.email);
      const allowed = await admitted(c, email, 'sign-in');
      if (allowed === null) return unavailable(c);
      if (!allowed.allowed) return invalid(c);
      const password =
        typeof data.password === 'string' &&
        data.password.length <= staffPasswordPolicy.maxLength
          ? data.password
          : '';
      const token = randomBytes(32).toString('base64url');
      const authenticated = await passwords.store.signIn({
        email,
        sessionTokenHash: digestStaffToken(token),
        userAgent: c.req.header('user-agent') ?? null,
        now: staff.now,
        verify: async (stored) => {
          const verified = await passwords.crypto.verify(stored, password);
          if (!verified || !stored || !passwords.crypto.needsRehash(stored))
            return verified;
          return {
            verified,
            replacementHash: await passwords.crypto.hash(password),
          };
        },
      });
      if (!authenticated) return invalid(c);
      const previous = staffCookieToken(c.req.raw);
      if (previous)
        await staff.sessions.revokeToken(
          digestStaffToken(previous),
          staff.now(),
        );
      cookie(c, token);
      return c.body(null, 204);
    } catch {
      return unavailable(c);
    }
  });

  app.post('/auth/password', async (c) => {
    try {
      const identity = await account(c);
      const token = staffCookieToken(c.req.raw);
      if (!identity || !token) return c.json({ error: 'Unauthorized' }, 401);
      const allowed = await admitted(
        c,
        identity.email ?? identity.subject,
        'change',
      );
      if (allowed === null) return unavailable(c);
      if (!allowed.allowed) return c.json({ error: 'Too many requests' }, 429);
      const data = await body(c);
      if (!isAcceptableStaffPassword(data.password))
        return c.json({ status: 'weak_password' }, 400);
      const passwordHash = await passwords.crypto.hash(data.password);
      const replacement = randomBytes(32).toString('base64url');
      const result = await passwords.store.set({
        accountId: identity.subject,
        sessionTokenHash: digestStaffToken(token),
        replacementSessionTokenHash: digestStaffToken(replacement),
        userAgent: c.req.header('user-agent') ?? null,
        passwordHash,
        now: staff.now,
      });
      if (result === 'reauthentication_required')
        return c.json({ status: result }, 403);
      if (result !== 'updated') return c.json({ error: 'Unauthorized' }, 401);
      cookie(c, replacement);
      return c.body(null, 204);
    } catch {
      return unavailable(c);
    }
  });

  app.post('/auth/password/reset', async (c) => {
    try {
      const data = await body(c);
      const email = normalizedEmail(data.email);
      const allowed = await admitted(c, email, 'reset');
      if (allowed === null) return unavailable(c);
      if (!allowed.allowed) return resetInvalid(c);
      if (!isAcceptableStaffPassword(data.password))
        return c.json({ status: 'weak_password' }, 400);
      // Hash before consuming the single-use mail proof: overload cannot lose it.
      const passwordHash = await passwords.crypto.hash(data.password);
      const token = randomBytes(32).toString('base64url');
      if (
        !(await passwords.recover({
          email,
          code: typeof data.code === 'string' ? data.code : '',
          clientKey: allowed.clientKey,
          passwordHash,
          sessionTokenHash: digestStaffToken(token),
          userAgent: c.req.header('user-agent') ?? null,
        }))
      )
        return resetInvalid(c);
      cookie(c, token);
      return c.body(null, 204);
    } catch {
      return unavailable(c);
    }
  });
}
