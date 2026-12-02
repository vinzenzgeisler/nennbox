import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { createStaffEmailDeliveryRepository } from './staff-email-delivery.js';

const id = '00000000-0000-4000-8000-000000000001';
const email = 'staff@example.test';
const now = new Date('2026-12-02T10:00:00Z');
const expires = new Date(+now + 600_000).toISOString();
const challengeId = 'c'.repeat(43);
const outbox = [
  id,
  email,
  challengeId,
  'de',
  expires,
  'staff-email-code:' + challengeId,
  'sealed-only',
  0,
  now.toISOString(),
];
const challenge = [
  email,
  challengeId,
  'a'.repeat(64),
  'de',
  now.toISOString(),
  expires,
  0,
  null,
  null,
];
type Step = { sql: RegExp | string; rows?: unknown[][]; error?: Error };
function fixture(steps: Step[]) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
    calls.push({ sql: config.text, params });
    const step = steps.shift();
    expect(step, config.text).toBeDefined();
    if (typeof step!.sql === 'string') expect(config.text).toBe(step!.sql);
    else expect(config.text).toMatch(step!.sql);
    if (step!.error) throw step!.error;
    return { rows: step!.rows ?? [] };
  });
  const db = drizzle({ client: { query } as unknown as Pool });
  return {
    repository: createStaffEmailDeliveryRepository(db),
    calls,
    done: () => expect(steps).toEqual([]),
  };
}
const begin = { sql: 'begin isolation level read committed' };
const commit = { sql: 'commit' };
const prefix = () => [
  begin,
  { sql: /^select "recipient" from "staff_email_outbox"/, rows: [[email]] },
  { sql: /^select pg_advisory_xact_lock\(24802, \$1\)$/ },
  { sql: /from "staff_email_outbox".*for update$/, rows: [outbox] },
];
describe('encrypted staff delivery SQL contract (scripted pg only)', () => {
  it('uses the issuance challenge lock before outbox; checks current binding, then removes all delivery data', async () => {
    const f = fixture([
      ...prefix(),
      { sql: /from "staff_email_challenge".*for update$/, rows: [challenge] },
      { sql: /^delete from "staff_email_outbox"/ },
      commit,
    ]);
    await f.repository.transact(id, async (tx) => {
      expect(tx.row).toMatchObject({
        recipient: email,
        sealedCode: 'sealed-only',
        attempts: 0,
      });
      expect(await tx.current(now)).toBe(true);
      await tx.remove();
    });
    expect(f.calls[2]!.params).toEqual([
      createHash('sha256').update(email).digest().readInt32BE(0),
    ]);
    expect(f.calls[4]!.params).toEqual([email, challengeId]);
    expect(f.calls[5]!.params).toEqual([id]);
    f.done();
  });
  it.each(
    [
      [],
      [[...challenge.slice(0, 7), now.toISOString(), null]],
      [[...challenge.slice(0, 6), 5, null, null]],
      [[...challenge.slice(0, 3), 'en', ...challenge.slice(4)]],
      [
        [
          ...challenge.slice(0, 4),
          new Date(+now + 1).toISOString(),
          ...challenge.slice(5),
        ],
      ],
    ].map((rows) => ({ rows })),
  )(
    'fails closed on unavailable, consumed, exhausted, mismatched or future challenge %j',
    async ({ rows }) => {
      const f = fixture([
        ...prefix(),
        { sql: /from "staff_email_challenge"/, rows },
        commit,
      ]);
      await f.repository.transact(id, async (tx) => {
        expect(await tx.current(now)).toBe(false);
      });
      f.done();
    },
  );
  it('rejects exact expiry before reading challenge', async () => {
    const f = fixture([...prefix(), commit]);
    await f.repository.transact(id, async (tx) => {
      expect(await tx.current(new Date(expires))).toBe(false);
    });
    f.done();
  });
  it.each([false, true])(
    'persists retry and ID-only job in one transaction (failure=%s)',
    async (fail) => {
      const f = fixture([
        ...prefix(),
        { sql: /^update "staff_email_outbox"/ },
        {
          sql: /^select graphile_worker.add_job/,
          ...(fail ? { error: new Error('schedule failed') } : {}),
        },
        { sql: fail ? 'rollback' : 'commit' },
      ]);
      const at = new Date(+now + 30_000);
      const promise = f.repository.transact(id, (tx) => tx.retry(1, at));
      if (fail) await expect(promise).rejects.toThrow();
      else await promise;
      expect(f.calls[5]!.params).toEqual([
        JSON.stringify({ outboxId: id }),
        at,
        'staff-email-code:' + id,
      ]);
      expect(JSON.stringify(f.calls[5])).not.toContain(email);
      f.done();
    },
  );
  it('ignores a row already purged by another worker', async () => {
    const f = fixture([begin, { sql: /^select "recipient"/ }, commit]);
    const run = vi.fn();
    await f.repository.transact(id, run);
    expect(run).not.toHaveBeenCalled();
    f.done();
  });
});
