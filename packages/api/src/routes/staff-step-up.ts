import { bodyLimit } from 'hono/body-limit';
import {
  digestStaffToken,
  staffCookieToken,
  type StaffEmailCodeHttp,
} from '../staff-auth.js';
import { resolveClientIdentity } from '../rate-limit.js';
import { staffPasskeyHostSupported } from '../staff-passkey-capability.js';
import type { ApiRoutesContext } from './context.js';

/** Inline proof only: never issues, rotates or revokes a session cookie. */
export function registerStaffStepUpRoutes(
  context: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
  trusted: Parameters<typeof resolveClientIdentity>[2],
) {
  const { app } = context;
  app.use(
    '/auth/step-up/*',
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => c.json({ error: 'Request body too large' }, 413),
    }),
  );
  app.post('/auth/step-up/:method/:action', async (c) => {
    const token = staffCookieToken(c.req.raw);
    if (!token || c.req.raw.headers.has('authorization'))
      return c.json({ error: 'Unauthorized' }, 401);
    const identity = await context.deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    if (identity?.issuer !== 'nennbox' || !identity.email)
      return c.json({ error: 'Unauthorized' }, 401);
    const env = (c.env ?? {}) as {
      incoming?: { socket?: { remoteAddress?: string } };
    };
    const address = resolveClientIdentity(
      env.incoming?.socket?.remoteAddress,
      c.req.header('x-forwarded-for'),
      trusted,
    );
    if (!address) return c.json({ error: 'Authentication unavailable' }, 503);
    const method = c.req.param('method');
    const action = c.req.param('action');
    if (!(
      (method === 'email-code' && ['request', 'redeem'].includes(action)) ||
      (method === 'passkey' && ['options', 'verify'].includes(action))
    ))
      return c.json({ error: 'Not found' }, 404);
    const budget = await staff.admission.consume(staff.clientKey(address), [
      { key: 'staff-step-up:' + action, limit: 30, windowMs: 60_000 },
    ]);
    if (!budget.allowed) return c.json({ status: 'invalid_proof' }, 429);
    try {
      const body: unknown = await c.req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ status: 'invalid_proof' }, 400);
      const data = body as Record<string, unknown>;
      const sessionTokenHash = digestStaffToken(token);
      if (method === 'email-code') {
        const service = staff.stepUpEmail?.(identity.subject, sessionTokenHash);
        if (!service)
          return c.json({ error: 'Authentication unavailable' }, 503);
        const clientKey = staff.clientKey(address);
        if (action === 'request') {
          await service.request({
            email: identity.email,
            clientKey,
            locale: data.locale === 'en' ? 'en' : 'de',
          });
          return c.json({ status: 'accepted' }, 202);
        }
        const result = await service.redeem({
          email: identity.email,
          clientKey,
          code: typeof data.code === 'string' ? data.code : '',
        });
        return result.status === 'authenticated' &&
          result.account.id === identity.subject
          ? c.body(null, 204)
          : c.json({ status: 'invalid_proof' }, 401);
      }
      if (!staff.passkeys || !staffPasskeyHostSupported(staff.canonicalOrigin))
        return c.json({ error: 'Authentication unavailable' }, 503);
      if (action === 'options')
        return c.json(
          await staff.passkeys.service.authenticationOptions({
            accountId: identity.subject,
            sessionTokenHash,
          }),
        );
      const result = await staff.passkeys.service.verifyAuthentication({
        stepUp: { accountId: identity.subject },
        sessionTokenHash,
        challengeToken: data.challengeToken,
        response: data.response as Parameters<
          typeof staff.passkeys.service.verifyAuthentication
        >[0]['response'],
      });
      return result.status === 'authenticated' &&
        result.accountId === identity.subject
        ? c.body(null, 204)
        : c.json({ status: 'invalid_proof' }, 401);
    } catch {
      return c.json({ error: 'Authentication unavailable' }, 503);
    }
  });
}
