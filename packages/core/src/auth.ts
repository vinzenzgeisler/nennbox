import { ProviderError } from './providers.js';
import {
  effectiveStaffSessionPolicy,
  isValidStaffSessionPolicy,
  staffSessionPolicy,
  type StaffSessionPolicy,
} from './auth-session-policy.js';
export {
  effectiveStaffSessionPolicy,
  isValidStaffSessionPolicy,
  staffSessionPolicy,
  type StaffSessionPolicy,
} from './auth-session-policy.js';
import type { ExternalIdentity, IdentityProvider } from './providers.js';

/** Deployment-wide staff identity; memberships remain organization-owned. */
export interface StaffAccount {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: true;
  readonly displayName: string;
  readonly locale: string;
  readonly status: 'active' | 'disabled';
}

export interface StaffSession {
  readonly id: string;
  readonly accountId: string;
  readonly tokenHash: string;
  readonly userAgent?: string | null;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly revokedAt: Date | null;
  readonly rememberMe?: boolean;
}

export interface StaffSessionRepository {
  /**
   * Atomically validate session + active account and touch lastSeenAt.
   * Reject revoked/expired sessions using the supplied bounded club policy.
   * Device opt-out caps both timeouts at 12h; reject future timestamps.
   * Read the supplied clock only after acquiring account and session locks.
   * Serialize with revocation/account disable so a touch cannot resurrect them.
   * Persist only token hashes; account disable must revoke every session.
   */
  authenticate(input: {
    readonly tokenHash: string;
    readonly now: () => Date;
    readonly idleTimeoutMs: number;
    readonly absoluteTimeoutMs: number;
  }): Promise<StaffAccount | null>;
}

/** Pure expiry policy shared with adapter contract tests; equality is expired. */
export function isStaffSessionActive(
  session: StaffSession,
  now: Date,
  policy: StaffSessionPolicy = staffSessionPolicy,
): boolean {
  if (!isValidStaffSessionPolicy(policy)) return false;
  const effective = effectiveStaffSessionPolicy(policy, session.rememberMe);
  const created = session.createdAt.getTime();
  const lastSeen = session.lastSeenAt.getTime();
  const time = now.getTime();
  return (
    session.revokedAt === null &&
    [created, lastSeen, time].every(Number.isFinite) &&
    created <= lastSeen &&
    lastSeen <= time &&
    time - lastSeen < effective.idleTimeoutMs &&
    time - created < effective.absoluteTimeoutMs
  );
}

/**
 * Session verification grants no permission and never bootstraps membership.
 * Token generation/digestion belongs to a cryptographic adapter, not Core.
 */
export function createStaffSessionIdentityProvider(input: {
  readonly sessions: StaffSessionRepository;
  readonly digestToken: (token: string) => Promise<string>;
  readonly now: () => Date;
  readonly sessionPolicy?: () => Promise<StaffSessionPolicy>;
}): IdentityProvider {
  return {
    async verify(credential): Promise<ExternalIdentity> {
      // The token adapter issues 32 random bytes encoded as unpadded base64url.
      if (!/^[A-Za-z0-9_-]{43}$/.test(credential)) throw unauthorized();
      const tokenHash = await input.digestToken(credential);
      const account = await input.sessions.authenticate({
        tokenHash,
        now: input.now,
        ...((await input.sessionPolicy?.()) ?? staffSessionPolicy),
      });
      if (!account || account.status !== 'active') throw unauthorized();
      return {
        issuer: 'nennbox',
        subject: account.id,
        email: account.email,
        emailVerified: account.emailVerified,
        displayName: account.displayName,
      };
    },
  };
}

function unauthorized(): ProviderError {
  return new ProviderError('unauthorized', 'Invalid staff session');
}

/** Cookie transport is added by the HTTP slice, separate from portal sessions. */
export const staffSessionCookie = Object.freeze({
  name: '__Host-nennbox-session',
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
});

/** Missing, opaque, malformed or foreign Origin must fail closed on writes. */
/**
 * Session cookies need a secure origin: HTTPS, or plain HTTP only on a loopback
 * host (local development and the isolated smoke stack, never reachable remotely).
 */
export function isSecureStaffOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.origin !== origin) return false;
    if (url.protocol === 'https:') return true;
    return (
      url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

export function isStaffRequestSameOrigin(
  origin: string | undefined,
  canonicalOrigin: string,
): boolean {
  if (!origin || origin === 'null') return false;
  try {
    const canonical = new URL(canonicalOrigin);
    if (!['https:', 'http:'].includes(canonical.protocol)) return false;
    // Origin is a serialized origin, not a URL with path, userinfo or query.
    return origin === canonical.origin && new URL(origin).origin === origin;
  } catch {
    return false;
  }
}
