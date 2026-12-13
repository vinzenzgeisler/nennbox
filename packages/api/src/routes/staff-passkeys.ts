import { randomBytes } from 'node:crypto';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import {
  isStaffRequestSameOrigin,
  normalizePasskeyName,
  staffSessionCookie,
  staffSessionPolicy,
  type ExternalIdentity,
} from '@nennbox/core';
import type { Context } from 'hono';
import { resolveClientIdentity } from '../rate-limit.js';
import {
  digestStaffToken,
  staffCookieToken,
  type StaffEmailCodeHttp,
} from '../staff-auth.js';
import type { ApiRoutesContext } from './context.js';

function publicPasskey(passkey: {
  id: string;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
}) {
  return {
    id: passkey.id,
    name: passkey.name,
    deviceType: passkey.deviceType,
    backedUp: passkey.backedUp,
    createdAt: passkey.createdAt.toISOString(),
    lastUsedAt: passkey.lastUsedAt?.toISOString() ?? null,
  };
}

function jsonObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Passkey management requires a built-in account cookie, never an OIDC bearer. */
async function requireStaffAccount(
  c: Context,
  context: ApiRoutesContext,
): Promise<ExternalIdentity | null> {
  if (!staffCookieToken(c.req.raw) || c.req.raw.headers.has('authorization'))
    return null;
  const identity = await context.deps.authenticator
    ?.authenticate(c.req.raw)
    .catch(() => null);
  return identity?.issuer === 'nennbox' ? identity : null;
}

function clientAddress(
  c: Context,
  trusted: Parameters<
    typeof import('../rate-limit.js').resolveClientIdentity
  >[2],
) {
  const env = (c.env ?? {}) as {
    incoming?: { socket?: { remoteAddress?: string } };
  };
  return resolveClientIdentity(
    env.incoming?.socket?.remoteAddress,
    c.req.header('x-forwarded-for'),
    trusted,
  );
}

export function registerStaffPasskeyRoutes(
  context: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
  trusted: Parameters<typeof resolveClientIdentity>[2],
): void {
  const passkeys = staff.passkeys;
  if (!passkeys) return;
  const { app } = context;
  app.use(
    '/auth/passkeys/*',
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );

  app.post('/auth/passkeys/authenticate/options', async (c) => {
    if (
      !isStaffRequestSameOrigin(c.req.header('origin'), staff.canonicalOrigin)
    )
      return c.json({ error: 'Forbidden' }, 403);
    const address = clientAddress(c, trusted);
    if (!address) return c.json({ error: 'Authentication unavailable' }, 503);
    const budget = await staff.admission.consume(staff.clientKey(address), [
      { key: 'staff-passkey-options-http', limit: 30, windowMs: 60_000 },
    ]);
    if (!budget.allowed) return c.json({ error: 'Too many requests' }, 429);
    try {
      return c.json(await passkeys.service.authenticationOptions());
    } catch {
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });

  app.post('/auth/passkeys/authenticate/verify', async (c) => {
    if (
      !isStaffRequestSameOrigin(c.req.header('origin'), staff.canonicalOrigin)
    )
      return c.json({ error: 'Forbidden' }, 403);
    const address = clientAddress(c, trusted);
    if (!address) return c.json({ error: 'Authentication unavailable' }, 503);
    const budget = await staff.admission.consume(staff.clientKey(address), [
      { key: 'staff-passkey-verify-http', limit: 30, windowMs: 60_000 },
    ]);
    if (!budget.allowed) return c.json({ status: 'invalid_passkey' }, 401);
    try {
      const body = jsonObject(await c.req.json().catch(() => null));
      if (!body) return c.json({ status: 'invalid_passkey' }, 401);
      const credentialId = (body.response as { id?: unknown } | undefined)?.id;
      if (typeof credentialId !== 'string' || credentialId.length > 1024)
        return c.json({ status: 'invalid_passkey' }, 401);
      const credentialBudget = await staff.admission.consume(
        digestStaffToken('staff-passkey:' + credentialId),
        [{ key: 'staff-passkey-account', limit: 10, windowMs: 60_000 }],
      );
      if (!credentialBudget.allowed)
        return c.json({ status: 'invalid_passkey' }, 401);
      const token = randomBytes(32).toString('base64url');
      const result = await passkeys.service.verifyAuthentication({
        challengeToken: body.challengeToken,
        response: body.response as Parameters<
          typeof passkeys.service.verifyAuthentication
        >[0]['response'],
        sessionTokenHash: digestStaffToken(token),
        ...(c.req.header('user-agent')
          ? { userAgent: c.req.header('user-agent')! }
          : {}),
      });
      if (result.status !== 'authenticated')
        return c.json({ status: 'invalid_passkey' }, 401);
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
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      console.error('Passkey authentication unavailable', {
        errorType: error instanceof Error ? error.name : 'Unknown',
        databaseCode:
          cause && typeof cause === 'object' && 'code' in cause
            ? cause.code
            : undefined,
        constraint:
          cause && typeof cause === 'object' && 'constraint' in cause
            ? cause.constraint
            : undefined,
      });
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });

  app.get('/auth/passkeys', async (c) => {
    const identity = await requireStaffAccount(c, context);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    const rows = await passkeys.store.list(identity.subject);
    return c.json({ passkeys: rows.map(publicPasskey) });
  });

  app.post('/auth/passkeys/register/options', async (c) => {
    const identity = await requireStaffAccount(c, context);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    const budget = await staff.admission.consume(
      'passkey-register:' + identity.subject,
      [{ key: 'staff-passkey-register-options', limit: 10, windowMs: 60_000 }],
    );
    if (!budget.allowed) return c.json({ error: 'Too many requests' }, 429);
    try {
      const result = await passkeys.service.registrationOptions({
        id: identity.subject,
        email: identity.email ?? '',
        displayName: identity.displayName ?? '',
      });
      return result
        ? c.json(result)
        : c.json({ error: 'Passkey limit reached' }, 409);
    } catch {
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });

  app.post('/auth/passkeys/register/verify', async (c) => {
    const identity = await requireStaffAccount(c, context);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    const budget = await staff.admission.consume(
      'passkey-register:' + identity.subject,
      [{ key: 'staff-passkey-register-verify', limit: 20, windowMs: 60_000 }],
    );
    if (!budget.allowed) return c.json({ error: 'Too many requests' }, 429);
    const body = jsonObject(await c.req.json().catch(() => null));
    if (!body) return c.json({ status: 'invalid_passkey' }, 400);
    try {
      const result = await passkeys.service.verifyRegistration({
        account: {
          id: identity.subject,
          email: identity.email ?? '',
          displayName: identity.displayName ?? '',
        },
        challengeToken: body.challengeToken,
        response: body.response as Parameters<
          typeof passkeys.service.verifyRegistration
        >[0]['response'],
        name: body.name,
      });
      return result.status === 'registered'
        ? c.json({ passkey: publicPasskey(result.passkey) }, 201)
        : c.json({ status: 'invalid_passkey' }, 400);
    } catch {
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });

  app.patch('/auth/passkeys/:id', async (c) => {
    const identity = await requireStaffAccount(c, context);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    const body = jsonObject(await c.req.json().catch(() => null));
    const name = normalizePasskeyName(body?.name);
    if (!name) return c.json({ error: 'Invalid name' }, 400);
    const changed = await passkeys.store.rename(
      identity.subject,
      c.req.param('id'),
      name,
      staff.now(),
    );
    return changed ? c.body(null, 204) : c.json({ error: 'Not found' }, 404);
  });

  app.delete('/auth/passkeys/:id', async (c) => {
    const identity = await requireStaffAccount(c, context);
    if (!identity) return c.json({ error: 'Unauthorized' }, 401);
    const removed = await passkeys.store.remove(
      identity.subject,
      c.req.param('id'),
      staff.now(),
    );
    return removed ? c.body(null, 204) : c.json({ error: 'Not found' }, 404);
  });
}
