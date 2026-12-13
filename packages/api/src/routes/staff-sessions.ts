import { deleteCookie } from 'hono/cookie';
import { formatStaffDevice, staffSessionCookie } from '@nennbox/core';
import {
  digestStaffToken,
  staffCookieToken,
  type StaffEmailCodeHttp,
} from '../staff-auth.js';
import type { ApiRoutesContext } from './context.js';

/** Active-device list and per-device revocation for the signed-in built-in account. */
export function registerStaffSessionRoutes(
  context: ApiRoutesContext,
  staff: StaffEmailCodeHttp,
): void {
  const { app, deps } = context;
  app.get('/auth/sessions', async (c) => {
    const token = staffCookieToken(c.req.raw);
    const identity = await deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    if (
      !token ||
      c.req.raw.headers.has('authorization') ||
      identity?.issuer !== 'nennbox'
    )
      return c.json({ error: 'Unauthorized' }, 401);
    const tokenHash = digestStaffToken(token);
    const locale = c.req.query('locale') === 'en' ? 'en' : 'de';
    const sessions = await staff.sessions.listActive(
      identity.subject,
      staff.now(),
    );
    return c.json({
      sessions: sessions.map((session) => ({
        id: session.id,
        device: formatStaffDevice(session.userAgent, locale),
        createdAt: session.createdAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
        current: session.tokenHash === tokenHash,
      })),
    });
  });

  app.delete('/auth/sessions/:id', async (c) => {
    const token = staffCookieToken(c.req.raw);
    const identity = await deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    if (
      !token ||
      c.req.raw.headers.has('authorization') ||
      identity?.issuer !== 'nennbox'
    )
      return c.json({ error: 'Unauthorized' }, 401);
    const id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/i.test(id))
      return c.json({ error: 'Not found' }, 404);
    const tokenHash = digestStaffToken(token);
    const sessions = await staff.sessions.listActive(
      identity.subject,
      staff.now(),
    );
    const target = sessions.find((session) => session.id === id);
    if (!target) return c.body(null, 204);
    await staff.sessions.revoke(identity.subject, id, staff.now());
    if (target.tokenHash === tokenHash)
      deleteCookie(c, staffSessionCookie.name, staffSessionCookie);
    return c.body(null, 204);
  });

  app.post('/auth/sessions/revoke-others', async (c) => {
    const token = staffCookieToken(c.req.raw);
    const identity = await deps.authenticator
      ?.authenticate(c.req.raw)
      .catch(() => null);
    if (
      !token ||
      c.req.raw.headers.has('authorization') ||
      identity?.issuer !== 'nennbox'
    )
      return c.json({ error: 'Unauthorized' }, 401);
    const tokenHash = digestStaffToken(token);
    const sessions = await staff.sessions.listActive(
      identity.subject,
      staff.now(),
    );
    const current = sessions.find((session) => session.tokenHash === tokenHash);
    if (current)
      await staff.sessions.revokeOthers(
        identity.subject,
        current.id,
        staff.now(),
      );
    return c.body(null, 204);
  });
}
