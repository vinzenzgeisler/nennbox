import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { staffSessionPolicy } from '@nennbox/core';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';

const now = new Date('2026-12-01T10:00:00Z');
const created = new Date('2026-12-01T09:00:00Z');
const id = '00000000-0000-4000-8000-000000000001';
const device = '00000000-0000-4000-8000-000000000002';
const hash = 'a'.repeat(64);
const replacement = 'b'.repeat(64);
const account = [
  id,
  'staff@example.test',
  'Staff',
  'de',
  'active',
  created.toISOString(),
];
const session = [
  device,
  id,
  hash,
  created.toISOString(),
  created.toISOString(),
  null,
];
const credentials = { tokenHash: hash, now: () => now, ...staffSessionPolicy };

type Step = {
  sql: string | RegExp;
  rows?: unknown[][];
  params?: unknown[];
  error?: Error;
};
function fixture(steps: Step[]) {
  const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
    const step = steps.shift();
    expect(step, config.text).toBeDefined();
    if (typeof step!.sql === 'string') expect(config.text).toBe(step!.sql);
    else expect(config.text).toMatch(step!.sql);
    if (step!.params) expect(params).toEqual(step!.params);
    if (step!.error) throw step!.error;
    return { rows: step!.rows ?? [] };
  });
  const db = drizzle({ client: { query } as unknown as Pool });
  return {
    accounts: createStaffAccountRepository(db),
    sessions: createStaffSessionRepository(db),
    done: () => expect(steps).toEqual([]),
    query,
  };
}
const begin = { sql: 'begin isolation level read committed' };
const commit = { sql: 'commit' };
const owner = {
  sql: /from "staff_session".*token_hash.* = \$1$/,
  rows: [[device, id]],
  params: [hash],
};
const lockAccount = {
  sql: /from "staff_account".*id.* = \$1 for update$/,
  rows: [account],
  params: [id],
};
const lockSession = {
  sql: /from "staff_session".*account_id.* = \$1.*id.* = \$2.*for update$/,
  rows: [session],
  params: [id, device],
};

describe('staff PostgreSQL query/transaction contract (no live database)', () => {
  it('updates only the active owning account and its membership-facing identity atomically', async () => {
    const f = fixture([
      { sql: 'begin' },
      lockAccount,
      {
        sql: /update "staff_account" set "display_name" = .*"locale" = .*where "staff_account"."id" = /,
        rows: [
          [
            id,
            'staff@example.test',
            'Sam',
            'en',
            'active',
            created.toISOString(),
          ],
        ],
        params: ['Sam', 'en', id],
      },
      { sql: /update "user_identity" set .*where .*"issuer" = .*"subject" = / },
      commit,
    ]);
    expect(
      await f.accounts.updateProfile(id, {
        displayName: ' Sam ',
        locale: 'en',
      }),
    ).toMatchObject({ id, displayName: 'Sam', locale: 'en' });
    f.done();
  });
  it('never updates a disabled account', async () => {
    const disabled = [...account];
    disabled[4] = 'disabled';
    const f = fixture([
      { sql: 'begin' },
      { ...lockAccount, rows: [disabled] },
      commit,
    ]);
    expect(
      await f.accounts.updateProfile(id, { displayName: 'Sam', locale: 'en' }),
    ).toBeNull();
    f.done();
  });
  it('rejects invalid names before starting a transaction', async () => {
    const f = fixture([]);
    await expect(
      f.accounts.updateProfile(id, { displayName: ' ', locale: 'en' }),
    ).rejects.toThrow();
    expect(f.query).not.toHaveBeenCalled();
  });
  it('samples the active-device clock only after taking the account lock', async () => {
    const f = fixture([
      begin,
      lockAccount,
      {
        sql: /from "staff_session".*order by "staff_session"\."last_seen_at" desc$/,
        rows: [session],
      },
      commit,
    ]);
    const clock = vi.fn(() => {
      expect(f.query).toHaveBeenCalledTimes(2);
      return now;
    });
    expect(await f.sessions.listActive(id, clock)).toMatchObject([
      { id: device },
    ]);
    expect(clock).toHaveBeenCalledTimes(1);
    f.done();
  });

  it('discovers ownership, locks account before session, touches only lastSeenAt and returns verified identity', async () => {
    const f = fixture([
      begin,
      owner,
      lockAccount,
      lockSession,
      {
        sql: /^update "staff_session" set "last_seen_at" = \$1 where "staff_session"."id" = \$2$/,
        params: [now.toISOString(), device],
      },
      commit,
    ]);
    expect(await f.sessions.authenticate(credentials)).toEqual({
      id,
      email: 'staff@example.test',
      emailVerified: true,
      displayName: 'Staff',
      locale: 'de',
      status: 'active',
    });
    f.done();
  });

  it.each(['missing', 'disabled'])(
    'rejects %s accounts after ownership discovery, before any session touch',
    async (state) => {
      const f = fixture([
        begin,
        owner,
        {
          ...lockAccount,
          rows:
            state === 'missing'
              ? []
              : [[...account.slice(0, 4), 'disabled', created.toISOString()]],
        },
        commit,
      ]);
      expect(await f.sessions.authenticate(credentials)).toBeNull();
      f.done();
    },
  );

  it.each([
    ['revoked', [...session.slice(0, 5), now.toISOString()]],
    [
      'idle boundary',
      [
        ...session.slice(0, 3),
        new Date(
          now.getTime() - staffSessionPolicy.idleTimeoutMs,
        ).toISOString(),
        new Date(
          now.getTime() - staffSessionPolicy.idleTimeoutMs,
        ).toISOString(),
        null,
      ],
    ],
    [
      'absolute boundary',
      [
        ...session.slice(0, 3),
        new Date(
          now.getTime() - staffSessionPolicy.absoluteTimeoutMs,
        ).toISOString(),
        now.toISOString(),
        null,
      ],
    ],
    [
      'future touch',
      [...session.slice(0, 4), new Date(now.getTime() + 1).toISOString(), null],
    ],
    ['missing after discovery', null],
    [
      'changed digest after discovery',
      [device, id, replacement, ...session.slice(3)],
    ],
  ])(
    're-reads and rejects %s under session lock without updating',
    async (_label, row) => {
      const f = fixture([
        begin,
        owner,
        lockAccount,
        { ...lockSession, rows: row ? [row] : [] },
        commit,
      ]);
      expect(await f.sessions.authenticate(credentials)).toBeNull();
      f.done();
    },
  );

  it('rejects an invalid clock after locking without touching the session', async () => {
    const f = fixture([begin, owner, lockAccount, lockSession, commit]);
    expect(
      await f.sessions.authenticate({
        ...credentials,
        now: () => new Date(NaN),
      }),
    ).toBeNull();
    f.done();
  });

  it('rejects missing credentials, invalid hashes/time and weakened expiry policy without SQL', async () => {
    const f = fixture([]);
    for (const patch of [
      { tokenHash: 'raw-secret' },
      { tokenHash: 'A'.repeat(64) },

      { idleTimeoutMs: staffSessionPolicy.idleTimeoutMs + 1 },
      { absoluteTimeoutMs: Infinity },
    ])
      expect(
        await f.sessions.authenticate({ ...credentials, ...patch }),
      ).toBeNull();
    expect(f.query).not.toHaveBeenCalled();
  });

  it('does not lock or touch when token discovery fails', async () => {
    const f = fixture([begin, { ...owner, rows: [] }, commit]);
    expect(await f.sessions.authenticate(credentials)).toBeNull();
    f.done();
  });

  it('creates a hash-only independent device only while holding an active account lock', async () => {
    const f = fixture([
      begin,
      lockAccount,
      {
        sql: /^insert into "staff_session"/,
        params: [
          id,
          hash,
          now.toISOString(),
          now.toISOString(),
          now.toISOString(),
        ],
        rows: [[device, id, hash, now.toISOString(), now.toISOString(), null]],
      },
      {
        sql: /^insert into "staff_email_audit"/,
        params: [
          'session-issued',
          'accepted',
          now.toISOString(),
          id,
          device,
          null,
        ],
      },
      commit,
    ]);
    expect(
      await f.sessions.create({ accountId: id, tokenHash: hash, now }),
    ).toMatchObject({
      id: device,
      accountId: id,
      tokenHash: hash,
      createdAt: now,
      lastSeenAt: now,
      revokedAt: null,
    });
    f.done();
  });

  it.each(['create', 'rotate'] as const)(
    'refuses %s for a disabled account',
    async (operation) => {
      const f = fixture([
        begin,
        {
          ...lockAccount,
          rows: [[...account.slice(0, 4), 'disabled', created.toISOString()]],
        },
        commit,
      ]);
      expect(
        await f.sessions[operation]({
          accountId: id,
          sessionId: device,
          tokenHash: replacement,
          now,
        }),
      ).toBeNull();
      f.done();
    },
  );

  it('rotates under account/session locks, revoking before inserting, with rollback on duplicate digest', async () => {
    const f = fixture([
      begin,
      lockAccount,
      lockSession,
      {
        sql: /^update "staff_session" set "revoked_at".*account_id.*revoked_at.*is null.*id/,
        params: [now.toISOString(), id, device],
      },
      {
        sql: /^insert into "staff_session"/,
        error: new Error('duplicate digest'),
      },
      { sql: 'rollback' },
    ]);
    await expect(
      f.sessions.rotate({
        accountId: id,
        sessionId: device,
        tokenHash: replacement,
        now,
      }),
    ).rejects.toThrow();
    f.done();
  });

  it.each(['revoke', 'revokeAll'] as const)(
    '%s takes the account lock first and preserves existing revocation',
    async (operation) => {
      const f = fixture([
        begin,
        lockAccount,
        {
          sql: /^update "staff_session" set "revoked_at".*account_id.*revoked_at.*is null/,
          params:
            operation === 'revoke'
              ? [now.toISOString(), id, device]
              : [now.toISOString(), id],
        },
        commit,
      ]);
      if (operation === 'revoke') await f.sessions.revoke(id, device, now);
      else await f.sessions.revokeAll(id, now);
      f.done();
    },
  );

  it('disables and revokes every device in the same transaction, account first', async () => {
    const f = fixture([
      begin,
      lockAccount,
      {
        sql: /^update "staff_account" set "status"/,
        params: ['disabled', id],
      },
      {
        sql: /^update "staff_session" set "revoked_at".*account_id.*revoked_at.*is null/,
        params: [now.toISOString(), id],
      },
      commit,
    ]);
    await f.accounts.disable(id, now);
    f.done();
  });

  it('normalizes verified-account email and inserts without upsert or membership writes', async () => {
    const f = fixture([
      {
        sql: /^insert into "staff_account".*returning/,
        params: ['staff@example.test', 'Staff', 'de'],
        rows: [account],
      },
    ]);
    expect(
      await f.accounts.createVerified({
        email: '  Staff@Example.Test ',
        displayName: 'Staff',
        locale: 'de',
      }),
    ).toMatchObject({ id, emailVerified: true });
    f.done();
  });
});
