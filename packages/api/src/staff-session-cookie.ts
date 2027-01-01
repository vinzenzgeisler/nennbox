import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import {
  effectiveStaffSessionPolicy,
  staffSessionCookie,
  staffSessionPolicy,
} from '@nennbox/core';
import { digestStaffToken, type StaffEmailCodeHttp } from './staff-auth.js';

/** All login methods share transport flags, bounded lifetime and device opt-out. */
export async function setStaffSessionCookie(
  c: Context,
  staff: StaffEmailCodeHttp,
  token: string,
  rememberMe: unknown = true,
) {
  if (typeof rememberMe !== 'boolean') throw new Error('Invalid rememberMe');
  const policy = effectiveStaffSessionPolicy(
    (await staff.sessionSettings?.get()) ?? staffSessionPolicy,
    rememberMe,
  );
  if (!rememberMe) {
    if (!staff.sessions.restrictToShortSession)
      throw new Error('Short sessions unavailable');
    await staff.sessions.restrictToShortSession(digestStaffToken(token));
  }
  setCookie(c, staffSessionCookie.name, token, {
    ...staffSessionCookie,
    ...(rememberMe ? { maxAge: policy.absoluteTimeoutMs / 1000 } : {}),
  });
}
