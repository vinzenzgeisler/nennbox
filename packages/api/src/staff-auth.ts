import { createHash, randomBytes } from 'node:crypto';
import {
  createStaffSessionIdentityProvider,
  type StaffSessionPolicy,
  staffSessionCookie,
  type StaffSessionStore,
  type StaffAccountRepository,
  type StaffPasskeyService,
  type StaffPasskeyStore,
  type StaffPasswordCrypto,
  type StaffPasswordStore,
  type StaffPasswordRecovery,
  type createStaffEmailCodeService,
} from '@nennbox/core';
import type { RegistrationRateLimiter } from './rate-limit.js';
import type { Authenticator } from './types.js';

export interface StaffEmailCodeHttp {
  canonicalOrigin: string;
  sessionSettings?: {
    get(): Promise<StaffSessionPolicy>;
    update(
      policy: StaffSessionPolicy,
      actor: string,
    ): Promise<StaffSessionPolicy>;
  };
  service: ReturnType<typeof createStaffEmailCodeService>;
  sessions: StaffSessionStore;
  profile?: Pick<StaffAccountRepository, 'getProfile' | 'updateProfile'>;
  passwords?: {
    crypto: StaffPasswordCrypto;
    store: StaffPasswordStore;
    recover: StaffPasswordRecovery;
  };
  stepUpEmail?(
    accountId: string,
    sessionTokenHash: string,
  ): ReturnType<typeof createStaffEmailCodeService>;
  passkeys?: {
    store: StaffPasskeyStore;
    service: StaffPasskeyService;
  };
  clientKey(address: string): string;
  admission: RegistrationRateLimiter;
  /** First-administrator proof held in memory; absent once the deployment is set up. */
  setupToken?: string;
  onSetupComplete?(): Promise<void>;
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
    ...(staff.sessionSettings
      ? { sessionPolicy: staff.sessionSettings.get }
      : {}),
  });
  return {
    async authenticate(request) {
      if (request.headers.has('authorization'))
        return (await bearer?.authenticate(request)) ?? null;
      const token = staffCookieToken(request);
      if (!token) return null;
      return provider.verify(token).catch(() => null);
    },
  };
}

/** Called only after committed email proof; repository rechecks active account. */
export async function issueStaffSession(
  staff: StaffEmailCodeHttp,
  accountId: string,
  userAgent?: string | null,
) {
  const token = randomBytes(32).toString('base64url');
  const session = await staff.sessions.create({
    accountId,
    tokenHash: digestStaffToken(token),
    now: staff.now(),
    ...(userAgent ? { userAgent } : {}),
  });
  return session ? token : null;
}
