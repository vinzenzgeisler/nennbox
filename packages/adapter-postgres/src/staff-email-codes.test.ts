import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import {
  createStaffEmailCodeService,
  staffEmailCodePolicy,
} from '@nennbox/core';
import {
  cleanupStaffEmailCodes,
  createStaffEmailCodeStore,
} from './staff-email-codes.js';
import { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  staffEmailAudit,
  staffEmailBudgets,
  staffEmailChallenges,
  staffEmailOutbox,
} from './staff-email-code-schema.js';

const email = 'staff@example.test';
const clientKey = 'a'.repeat(64);
const now = new Date('2026-12-02T10:00:00Z');
const crypto = createStaffEmailCodeCrypto('b'.repeat(64));
const secret = crypto.issue(email);
const challenge = {
  id: secret.id,
  codeHash: secret.codeHash,
  locale: 'de' as const,
  createdAt: now,
  expiresAt: new Date(+now + staffEmailCodePolicy.lifetimeMs),
  attempts: 0,
  consumedAt: null,
  nextAttemptAt: null,
};
const challengeRow = [
  email,
  challenge.id,
  challenge.codeHash,
  'de',
  now.toISOString(),
  challenge.expiresAt.toISOString(),
  0,
  null,
  null,
];
type Step = {
  sql: string | RegExp;
  rows?: unknown[][];
  params?: unknown[];
  error?: Error;
};
function fixture(steps: Step[]) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
    calls.push({ sql: config.text, params });
    const step = steps.shift();
    expect(step, config.text).toBeDefined();
    if (typeof step!.sql === 'string') expect(config.text).toBe(step!.sql);
    else expect(config.text).toMatch(step!.sql);
    if (step!.params) expect(params).toEqual(step!.params);
    if (step!.error) throw step!.error;
    return { rows: step!.rows ?? [] };
  });
  const db = drizzle({ client: { query } as unknown as Pool });
  const store = createStaffEmailCodeStore(db);
  return { db, store, calls, done: () => expect(steps).toEqual([]) };
}
const begin = { sql: 'begin isolation level read committed' };
const commit = { sql: 'commit' };
const locks = () => [
  ...Array.from({ length: 4 }, () => ({
    sql: /^select pg_advisory_xact_lock\(24801, \$1\)$/,
  })),
  { sql: /^select pg_advisory_xact_lock\(24802, \$1\)$/ },
];
const readChallenge = {
  sql: /from "staff_email_challenge".*email.* = \$1 for update$/,
  rows: [challengeRow],
  params: [email],
};
const writeChallenge = {
  sql: /^insert into "staff_email_challenge".*on conflict \("email"\) do update/,
};
const audit = { sql: /^insert into "staff_email_audit"/ };
const emailKey = createHash('sha256').update(email).digest('hex');
const budget = (action: 'request' | 'verify', count = 0) => [
  {
    sql: /from "staff_email_budget".*for update$/,
    params: [action + '-ip', clientKey],
    rows: count ? [[action + '-ip', clientKey, now.toISOString(), count]] : [],
  },
  {
    sql: /^insert into "staff_email_budget".*on conflict \("lane","key"\) do update/,
  },
  {
    sql: /from "staff_email_budget".*for update$/,
    params: [action + '-email', emailKey],
  },
  {
    sql: /^insert into "staff_email_budget".*on conflict \("lane","key"\) do update/,
  },
];

describe('staff email-code PostgreSQL contract (scripted pg, no database)', () => {
  it('takes sorted actual budget locks before challenge, with shared email/IP keys', async () => {
    const f = fixture([
      begin,
      ...locks(),
      ...budget('request'),
      { sql: /from "staff_email_challenge".*for update$/ },
      audit,
      commit,
    ]);
    await f.store.transact({ email, clientKey }, async (tx) => {
      for (const lane of ['request-ip', 'request-email'] as const) {
        expect(await tx.getBudget(lane)).toBeNull();
        await tx.putBudget(lane, { count: 1, startedAt: now });
      }
      expect(await tx.getChallenge()).toBeNull();
      await tx.audit({ action: 'request', outcome: 'accepted', now });
    });
    const ids = f.calls.slice(1, 5).map((call) => call.params[0] as number);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    f.done();
  });

  it('shares IP locks across emails and email locks across clients even when rows are absent', async () => {
    const f = fixture(
      Array.from({ length: 3 }, () => [begin, ...locks(), commit]).flat(),
    );
    for (const context of [
      { email, clientKey },
      { email: 'other@example.test', clientKey },
      { email, clientKey: 'c'.repeat(64) },
    ])
      await f.store.transact(context, async () => undefined);
    const first = f.calls.slice(1, 5).map((call) => call.params[0]);
    const second = f.calls.slice(8, 12).map((call) => call.params[0]);
    const third = f.calls.slice(15, 19).map((call) => call.params[0]);
    expect(first.filter((id) => second.includes(id))).toHaveLength(2);
    expect(first.filter((id) => third.includes(id))).toHaveLength(2);
    expect(f.calls[5]!.params).toEqual(f.calls[19]!.params);
    f.done();
  });

  it('commits the real request orchestration without account lookup or external mail', async () => {
    const f = fixture([
      begin,
      ...locks(),
      ...budget('request'),
      { sql: /from "staff_email_challenge".*for update$/ },
      writeChallenge,
      readChallenge,
      {
        sql: /^insert into "staff_email_outbox"/,
        rows: [['00000000-0000-4000-8000-000000000001']],
      },
      {
        sql: /^select graphile_worker.add_job/,
        params: [
          JSON.stringify({ outboxId: '00000000-0000-4000-8000-000000000001' }),
          now,
          'staff-email-code:00000000-0000-4000-8000-000000000001',
        ],
      },
      audit,
      commit,
    ]);
    const service = createStaffEmailCodeService({
      store: f.store,
      crypto: { ...crypto, issue: () => secret },
      now: () => now,
    });
    expect(await service.request({ email, clientKey, locale: 'de' })).toEqual({
      status: 'accepted',
    });
    f.done();
  });

  it.each([
    ['consumed', [...challengeRow.slice(0, 6), 1, now.toISOString(), null]],
    ['exhausted', [...challengeRow.slice(0, 6), 5, null, null]],
    [
      'backoff',
      [
        ...challengeRow.slice(0, 6),
        1,
        null,
        new Date(+now + 1000).toISOString(),
      ],
    ],
  ])(
    're-reads %s challenge state after locks before deciding, without a second acceptance',
    async (_state, row) => {
      const f = fixture([
        begin,
        ...locks(),
        ...budget('verify'),
        { ...readChallenge, rows: [row] },
        audit,
        commit,
      ]);
      const service = createStaffEmailCodeService({
        store: f.store,
        crypto,
        now: () => now,
      });
      expect(
        await service.redeem({
          email,
          clientKey,
          code: crypto.openDelivery(email, secret.id, secret.sealedCode),
        }),
      ).toEqual({ status: 'invalid_code' });
      f.done();
    },
  );

  it('atomically writes challenge, encrypted idempotent delivery and privacy-minimal audit without accounts', async () => {
    const f = fixture([
      begin,
      ...locks(),
      writeChallenge,
      readChallenge,
      {
        sql: /^insert into "staff_email_outbox".*on conflict \("idempotency_key"\) do nothing/,
      },
      audit,
      commit,
    ]);
    await f.store.transact({ email, clientKey }, async (tx) => {
      await tx.putChallenge(challenge);
      await tx.enqueueMail({
        recipient: email,
        challengeId: secret.id,
        locale: 'de',
        expiresAt: challenge.expiresAt,
        sealedCode: secret.sealedCode,
        idempotencyKey: 'staff-email-code:' + secret.id,
      });
      await tx.audit({ action: 'request', outcome: 'accepted', now });
    });
    const delivery = f.calls.find((call) =>
      call.sql.startsWith('insert into "staff_email_outbox"'),
    )!;
    expect(delivery.params).toContain(secret.sealedCode);
    expect(delivery.params).not.toContain(secret.codeHash);
    expect(delivery.params).not.toContain(
      crypto.openDelivery(email, secret.id, secret.sealedCode),
    );
    expect(
      f.calls.find((call) =>
        call.sql.startsWith('insert into "staff_email_audit"'),
      )!.params,
    ).toEqual(['request', 'accepted', now.toISOString()]);
    f.done();
  });

  it.each(['active', 'disabled'])(
    'consumes before resolving %s account under the shared account lock, never updates profile/status',
    async (status) => {
      const accountId = '00000000-0000-4000-8000-000000000001';
      const f = fixture([
        begin,
        ...locks(),
        ...budget('verify'),
        readChallenge,
        writeChallenge,
        {
          sql: /^insert into "staff_account".*on conflict \("email"\) do nothing/,
        },
        { sql: /from "staff_account".*email.* = \$1$/, rows: [[accountId]] },
        {
          sql: /from "staff_account".*id.* = \$1 for update$/,
          params: [accountId],
          rows: [
            [accountId, email, 'Preserved', 'en', status, now.toISOString()],
          ],
        },
        audit,
        commit,
      ]);
      const service = createStaffEmailCodeService({
        store: f.store,
        crypto,
        now: () => now,
      });
      const result = await service.redeem({
        email,
        clientKey,
        code: crypto.openDelivery(email, secret.id, secret.sealedCode),
      });
      expect(result).toEqual(
        status === 'active'
          ? {
              status: 'authenticated',
              account: {
                id: accountId,
                email,
                emailVerified: true,
                displayName: 'Preserved',
                locale: 'en',
                status,
              },
            }
          : { status: 'invalid_code' },
      );
      expect(
        f.calls.some((call) =>
          /update "staff_account"|staff_session|membership|invitation/.test(
            call.sql,
          ),
        ),
      ).toBe(false);
      f.done();
    },
  );

  it('charges both budgets and rejects saturated IP before consuming a challenge or resolving accounts', async () => {
    const f = fixture([
      begin,
      ...locks(),
      ...budget('verify', 101),
      readChallenge,
      audit,
      commit,
    ]);
    const service = createStaffEmailCodeService({
      store: f.store,
      crypto,
      now: () => now,
    });
    expect(await service.redeem({ email, clientKey, code: '000000' })).toEqual({
      status: 'invalid_code',
    });
    f.done();
  });

  it.each(['outbox', 'schedule', 'audit', 'account'])(
    'rolls back the transaction on %s persistence failure',
    async (failure) => {
      const error = new Error('Persistence failed');
      const steps =
        failure === 'outbox'
          ? [
              writeChallenge,
              readChallenge,
              { sql: /^insert into "staff_email_outbox"/, error },
            ]
          : failure === 'schedule'
            ? [
                writeChallenge,
                readChallenge,
                {
                  sql: /^insert into "staff_email_outbox"/,
                  rows: [['00000000-0000-4000-8000-000000000001']],
                },
                { sql: /^select graphile_worker.add_job/, error },
              ]
            : failure === 'account'
              ? [writeChallenge, { sql: /^insert into "staff_account"/, error }]
              : [writeChallenge, { ...audit, error }];
      const f = fixture([begin, ...locks(), ...steps, { sql: 'rollback' }]);
      await expect(
        f.store.transact({ email, clientKey }, async (tx) => {
          await tx.putChallenge(
            failure === 'account'
              ? { ...challenge, attempts: 1, consumedAt: now }
              : challenge,
          );
          if (failure === 'account') return tx.resolveVerifiedAccount('de');
          if (failure === 'outbox' || failure === 'schedule')
            return tx.enqueueMail({
              recipient: email,
              challengeId: secret.id,
              locale: 'de',
              expiresAt: challenge.expiresAt,
              sealedCode: secret.sealedCode,
              idempotencyKey: 'staff-email-code:' + secret.id,
            });
          await tx.audit({ action: 'request', outcome: 'accepted', now });
        }),
      ).rejects.toMatchObject({ cause: error });
      f.done();
    },
  );

  it('refuses account resolution without consumed proof and rejects mismatched mail binding', async () => {
    const f = fixture([
      begin,
      ...locks(),
      { sql: 'rollback' },
      begin,
      ...locks(),
      readChallenge,
      { sql: 'rollback' },
    ]);
    await expect(
      f.store.transact({ email, clientKey }, (tx) =>
        tx.resolveVerifiedAccount('de'),
      ),
    ).rejects.toThrow('Email proof required');
    await expect(
      f.store.transact({ email, clientKey }, (tx) =>
        tx.enqueueMail({
          recipient: 'other@example.test',
          challengeId: secret.id,
          locale: 'de',
          expiresAt: challenge.expiresAt,
          sealedCode: secret.sealedCode,
          idempotencyKey: 'staff-email-code:' + secret.id,
        }),
      ),
    ).rejects.toThrow('Invalid staff email delivery');
    f.done();
  });

  it('cleans bounded old rows with SKIP LOCKED, outside authentication, and validates retention inputs', async () => {
    const f = fixture([
      begin,
      ...Array.from({ length: 4 }, () => ({
        sql: /^delete from "staff_email_.*limit \$2 for update skip locked/s,
      })),
      commit,
    ]);
    await cleanupStaffEmailCodes(f.db, now, 12);
    expect(f.calls.slice(1, 5).map((call) => call.params)).toEqual([
      ...Array.from({ length: 3 }, () => [
        '2026-12-01T10:00:00.000Z',
        12,
        '2026-12-01T10:00:00.000Z',
      ]),
      ['2026-11-02T10:00:00.000Z', 12, '2026-11-02T10:00:00.000Z'],
    ]);
    await expect(cleanupStaffEmailCodes(f.db, now, 1001)).rejects.toThrow(
      'Invalid authentication retention',
    );
    f.done();
  });

  it('defines constrained deployment-global tables without raw delivery codes, tenants or account grants', () => {
    const dialect = new PgDialect();
    for (const table of [
      staffEmailChallenges,
      staffEmailBudgets,
      staffEmailOutbox,
      staffEmailAudit,
    ]) {
      const config = getTableConfig(table);
      expect(config.foreignKeys).toEqual([]);
      expect(config.checks.length).toBeGreaterThan(0);
      if (table !== staffEmailAudit)
        expect(config.columns.map((column) => column.name)).not.toContain(
          'organization_id',
        );
    }
    const checks = getTableConfig(staffEmailOutbox).checks;
    const envelope = checks.find((check) =>
      check.name.endsWith('envelope_check'),
    )!;
    expect(dialect.sqlToQuery(envelope.value).sql).toContain('^v1\\.');
    expect(
      getTableConfig(staffEmailAudit).columns.map((column) => column.name),
    ).toEqual([
      'id',
      'action',
      'outcome',
      'occurred_at',
      'account_id',
      'session_id',
      'organization_id',
    ]);
  });
});
