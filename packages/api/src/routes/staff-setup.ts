import { createHash, timingSafeEqual } from 'node:crypto';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import {
  organizationId,
  staffSessionCookie,
  staffSessionPolicy,
} from '@nennbox/core';
import { resolveClientIdentity } from '../rate-limit.js';
import type { compileTrustedProxyList } from '../rate-limit.js';
import { issueStaffSession, type StaffEmailCodeHttp } from '../staff-auth.js';
import type { ApiDeps } from '../types.js';
import type { ApiRoutesContext } from './context.js';

/** The setup token only works while the organization has no membership at all. */
export async function isStaffSetupOpen(deps: ApiDeps): Promise<boolean> {
  const orgId = deps.config.organizationId;
  if (!deps.staffEmailCode?.setupToken || !orgId) return false;
  try {
    return (
      (await deps.memberships?.hasNoMembers?.(organizationId(orgId))) === true
    );
  } catch {
    return false;
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * First administrator: the operator-held setup token plus email proof creates the
 * account and the single admin membership. Answers never say which part failed.
 */
export function registerStaffSetupRoute(
  context: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
  trusted: ReturnType<typeof compileTrustedProxyList>,
): void {
  const { app, deps } = context;
  app.use(
    '/auth/setup',
    bodyLimit({
      maxSize: 2048,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );
  app.post('/auth/setup', async (c) => {
    const rejected = () => c.json({ status: 'invalid_setup' }, 401);
    try {
      const env = (c.env ?? {}) as {
        incoming?: { socket?: { remoteAddress?: string } };
      };
      const address = resolveClientIdentity(
        env.incoming?.socket?.remoteAddress,
        c.req.header('x-forwarded-for'),
        trusted,
      );
      if (!address) return c.json({ error: 'Authentication unavailable' }, 503);
      const clientKey = staff.clientKey(address);
      const budget = await staff.admission.consume(clientKey, [
        { key: 'staff-setup-http', limit: 10, windowMs: 60_000 },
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
      const token = typeof data.token === 'string' ? data.token : '';
      const expected = staff.setupToken;
      // Compare fixed-length digests so the check does not leak the token.
      if (
        !expected ||
        !timingSafeEqual(digest(token), digest(expected)) ||
        !(await isStaffSetupOpen(deps))
      )
        return rejected();
      const result = await staff.service.redeem({
        email: typeof data.email === 'string' ? data.email : '',
        clientKey,
        code: typeof data.code === 'string' ? data.code : '',
      });
      if (result.status !== 'authenticated') return rejected();
      const { account } = result;
      // The membership repository serializes first-administrator claims and
      // refuses once any membership exists, so a lost race yields no role.
      const permissions = await deps.memberships!.resolvePermissions(
        {
          issuer: 'nennbox',
          subject: account.id,
          email: account.email,
          emailVerified: true,
        },
        organizationId(deps.config.organizationId!),
        { issuer: 'nennbox', subject: account.id },
      );
      if (!permissions.has('role:admin')) return rejected();
      const session = await issueStaffSession(
        staff,
        account.id,
        c.req.header('user-agent'),
      );
      if (!session) return rejected();
      delete staff.setupToken;
      // Membership already closes setup even if disk cleanup needs a restart retry.
      await staff.onSetupComplete?.().catch(() => {
        console.warn('NENNBOX: setup token cleanup failed; restart to retry.');
      });
      setCookie(c, staffSessionCookie.name, session, {
        ...staffSessionCookie,
        maxAge: staffSessionPolicy.absoluteTimeoutMs / 1000,
      });
      return c.body(null, 204);
    } catch {
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });
}
