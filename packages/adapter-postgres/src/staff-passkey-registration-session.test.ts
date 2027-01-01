import { expect, it, vi } from 'vitest';
import { staffSessionPolicy } from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { freshRegistrationSession } from './staff-passkey-registration-session.js';

const now = new Date('2026-12-20T18:00:00Z');
const ago = (milliseconds: number) => new Date(now.getTime() - milliseconds);
const hash = 'a'.repeat(64);
function fixture(overrides: Record<string, unknown> = {}) {
  const row = {
    createdAt: ago(60_000),
    lastSeenAt: now,
    revokedAt: null,
    provenAt: null,
    // Genuine sign-in fixture: authentication coincides with cookie issuance.
    authenticatedAt:
      'createdAt' in overrides ? overrides.createdAt : ago(60_000),
    ...overrides,
  };
  const locked = vi.fn(async () => [row]);
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: locked }) }) }),
  } as unknown as TransactionDatabase;
  return { tx, locked };
}

it.each([
  [{}, true],
  [{ createdAt: ago(299_999) }, true],
  [{ createdAt: ago(300_000) }, false],
  [{ createdAt: ago(360_000) }, false],
  [{ createdAt: ago(360_000), provenAt: ago(1_000) }, true],
  [{ createdAt: ago(360_000), provenAt: ago(300_000) }, false],
  [{ createdAt: ago(360_000), provenAt: ago(-1) }, false],
  [{ createdAt: ago(-1) }, false],
  [{ revokedAt: now }, false],
  [{ createdAt: ago(31 * 86400_000), provenAt: now }, false],
  [
    {
      createdAt: ago(86400_000),
      lastSeenAt: ago(13 * 3600_000),
      provenAt: now,
    },
    false,
  ],
])(
  'checks sign-in or session-specific proof without extending timeouts: %j',
  async (changes, expected) => {
    const { tx, locked } = fixture(changes);
    expect(
      await freshRegistrationSession(tx, 'account', hash, now, {
        ...staffSessionPolicy,
        idleTimeoutMs: 12 * 3600_000,
      }),
    ).toBe(expected);
    expect(locked).toHaveBeenCalledWith('update');
  },
);

it('does not use a new cookie creation time as an authentication proof', async () => {
  for (const authenticatedAt of [null, ago(300_000)]) {
    const { tx } = fixture({ createdAt: now, authenticatedAt });
    expect(await freshRegistrationSession(tx, 'account', hash, now)).toBe(
      false,
    );
  }
});

it('rejects malformed session digests and time before querying', async () => {
  const { tx, locked } = fixture();
  expect(
    await freshRegistrationSession(tx, 'account', 'raw-session', now),
  ).toBe(false);
  expect(
    await freshRegistrationSession(tx, 'account', hash, new Date(NaN)),
  ).toBe(false);
  expect(locked).not.toHaveBeenCalled();
});

it('uses a current ninety-day club policy without extending the five-minute proof window', async () => {
  const policy = {
    idleTimeoutMs: 7 * 86400_000,
    absoluteTimeoutMs: 90 * 86400_000,
  };
  const { tx } = fixture({
    createdAt: ago(40 * 86400_000),
    lastSeenAt: ago(86400_000),
    provenAt: ago(1000),
  });
  expect(await freshRegistrationSession(tx, 'account', hash, now, policy)).toBe(
    true,
  );
  expect(
    await freshRegistrationSession(tx, 'account', hash, now, {
      ...policy,
      absoluteTimeoutMs: 30 * 86400_000,
    }),
  ).toBe(false);
  const stale = fixture({
    createdAt: ago(40 * 86400_000),
    provenAt: ago(300_000),
  });
  expect(
    await freshRegistrationSession(stale.tx, 'account', hash, now, policy),
  ).toBe(false);
});
