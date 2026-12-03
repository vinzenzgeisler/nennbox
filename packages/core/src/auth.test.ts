import { describe, expect, it, vi } from 'vitest';
import {
  createStaffSessionIdentityProvider,
  isStaffRequestSameOrigin,
  isStaffSessionActive,
  staffSessionCookie,
  staffSessionPolicy,
  type StaffAccount,
  type StaffSession,
} from './auth.js';

const now = new Date('2026-12-01T10:00:00Z');
const token = 'a'.repeat(43);
const account: StaffAccount = {
  id: 'account-a',
  email: 'staff@example.org',
  emailVerified: true,
  displayName: 'Staff',
  locale: 'de',
  status: 'active',
};
const session: StaffSession = {
  id: 'session-a',
  accountId: account.id,
  tokenHash: 'digest',
  createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
  lastSeenAt: new Date(now.getTime() - 1000),
  revokedAt: null,
};

function fixture(result: StaffAccount | null = account) {
  const authenticate = vi.fn(async () => result);
  const digestToken = vi.fn(async () => 'digest');
  const provider = createStaffSessionIdentityProvider({
    sessions: { authenticate },
    digestToken,
    now: () => now,
  });
  return { provider, authenticate, digestToken };
}

describe('built-in staff identity boundary', () => {
  it('passes only the digest to atomic authentication and grants no permissions', async () => {
    const { provider, authenticate, digestToken } = fixture();
    expect(await provider.verify(token)).toEqual({
      issuer: 'nennbox',
      subject: account.id,
      email: account.email,
      emailVerified: true,
      displayName: account.displayName,
    });
    expect(digestToken).toHaveBeenCalledWith(token);
    expect(authenticate).toHaveBeenCalledExactlyOnceWith({
      tokenHash: 'digest',
      now: expect.any(Function),
      ...staffSessionPolicy,
    });
    expect(JSON.stringify(authenticate.mock.calls)).not.toContain(token);
  });

  it('passes a lazy clock so persistence decides expiry after lock acquisition', async () => {
    const { provider, authenticate } = fixture();
    await provider.verify(token);
    expect(authenticate.mock.calls[0]).toEqual([
      expect.objectContaining({ now: expect.any(Function) }),
    ]);
  });

  it.each(['', 'abc', 'a'.repeat(42), 'a'.repeat(44), '/'.repeat(43)])(
    'rejects malformed credentials without accessing persistence (%s)',
    async (credential) => {
      const { provider, authenticate, digestToken } = fixture();
      await expect(provider.verify(credential)).rejects.toMatchObject({
        code: 'unauthorized',
        message: 'Invalid staff session',
      });
      expect(authenticate).not.toHaveBeenCalled();
      expect(digestToken).not.toHaveBeenCalled();
    },
  );

  it.each([null, { ...account, status: 'disabled' as const }])(
    'rejects absent or disabled accounts uniformly',
    async (result) => {
      await expect(
        fixture(result).provider.verify(token),
      ).rejects.toMatchObject({
        code: 'unauthorized',
        message: 'Invalid staff session',
      });
    },
  );

  it('does not mask persistence failures as authenticated identities', async () => {
    const { provider, authenticate } = fixture();
    authenticate.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(provider.verify(token)).rejects.toThrow(
      'database unavailable',
    );
  });
});

describe('staff session lifetime', () => {
  it('accepts a live session', () => {
    expect(isStaffSessionActive(session, now)).toBe(true);
  });

  it.each([
    { revokedAt: now },
    { lastSeenAt: new Date(now.getTime() - staffSessionPolicy.idleTimeoutMs) },
    {
      createdAt: new Date(now.getTime() - staffSessionPolicy.absoluteTimeoutMs),
      lastSeenAt: now,
    },
    { createdAt: new Date(now.getTime() + 1) },
    { lastSeenAt: new Date(now.getTime() + 1) },
    { lastSeenAt: new Date(session.createdAt.getTime() - 1) },
    { createdAt: new Date(NaN) },
    { lastSeenAt: new Date(NaN) },
  ])('fails closed at expiry/revocation or invalid timestamps: %o', (patch) => {
    expect(isStaffSessionActive({ ...session, ...patch }, now)).toBe(false);
  });

  it('rejects invalid current time', () => {
    expect(isStaffSessionActive(session, new Date(NaN))).toBe(false);
  });

  it('touching idle time never extends absolute lifetime', () => {
    expect(
      isStaffSessionActive(
        { ...session, lastSeenAt: now },
        new Date(
          session.createdAt.getTime() + staffSessionPolicy.absoluteTimeoutMs,
        ),
      ),
    ).toBe(false);
  });

  it('fixes the host-only cookie attributes without a Domain attribute', () => {
    expect(staffSessionCookie).toEqual({
      name: '__Host-nennbox-session',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });
});

describe('staff write Origin policy', () => {
  const canonical = 'https://admin.example.org';
  it('accepts exactly the canonical origin', () => {
    expect(isStaffRequestSameOrigin(canonical, canonical)).toBe(true);
  });
  it.each([
    undefined,
    '',
    'null',
    'https://evil.example.org',
    'http://admin.example.org',
    'https://admin.example.org:444',
    'https://admin.example.org.evil.test',
    'https://admin.example.org/',
    'https://admin.example.org/path',
    'https://admin.example.org?x=1',
    'https://user@admin.example.org',
    'https://admin.example.org https://evil.test',
  ])('rejects missing, opaque, foreign or non-origin values: %s', (origin) => {
    expect(isStaffRequestSameOrigin(origin, canonical)).toBe(false);
  });
  it.each(['invalid', 'file:///tmp/test'])(
    'rejects invalid config: %s',
    (config) => {
      expect(isStaffRequestSameOrigin(canonical, config)).toBe(false);
    },
  );
});
