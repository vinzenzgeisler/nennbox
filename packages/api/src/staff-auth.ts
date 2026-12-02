import { createHash, randomBytes } from 'node:crypto';
import {
  createStaffSessionIdentityProvider,
  staffSessionCookie,
  type StaffSessionStore,
  type createStaffEmailCodeService,
} from '@nennbox/core';
import type { RegistrationRateLimiter } from './rate-limit.js';
import type { Authenticator } from './types.js';

export interface StaffEmailCodeHttp {
  canonicalOrigin: string;
  service: ReturnType<typeof createStaffEmailCodeService>;
  sessions: StaffSessionStore;
  clientKey(address: string): string;
  admission: RegistrationRateLimiter;
  /** First-administrator proof held in memory; absent once the deployment is set up. */
  setupToken?: string;
  now(): Date;
}

export const digestStaffToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export function staffCookieToken(request: Request): string | null {
  const values = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.split('=')[0] === staffSessionCookie.name);
  if (values.length !== 1) return null;
  const token = values[0]!.slice(staffSessionCookie.name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export const hasStaffCookie = (request: Request): boolean =>
  (request.headers.get('cookie') ?? '')
    .split(';')
    .some((part) => part.trim().split('=')[0] === staffSessionCookie.name);

/** Authorization always takes precedence; invalid bearer never downgrades to cookies. */
export function createStaffCookieAuthenticator(
  staff: StaffEmailCodeHttp,
  bearer?: Authenticator,
): Authenticator {
  const provider = createStaffSessionIdentityProvider({
    sessions: staff.sessions,
    digestToken: async (token) => digestStaffToken(token),
    now: staff.now,
  });
  return {
    async authenticate(request) {
      if (request.headers.has('authorization'))
        return (await bearer?.authenticate(request)) ?? null;
      const token = staffCookieToken(request);
      if (!token) return null;
      // Parallel requests of one browser queue on the session lock; one that took
      // its clock reading earlier can find lastSeenAt already advanced by a later one.
      // The adapter rightly refuses that, so retry with a fresh reading. A really
      // invalid session fails identically every time.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const identity = await provider.verify(token).catch(() => null);
        if (identity) return identity;
      }
      return null;
    },
  };
}

/** Called only after committed email proof; repository rechecks active account. */
export async function issueStaffSession(
  staff: StaffEmailCodeHttp,
  accountId: string,
) {
  const token = randomBytes(32).toString('base64url');
  const session = await staff.sessions.create({
    accountId,
    tokenHash: digestStaffToken(token),
    now: staff.now(),
  });
  return session ? token : null;
}
