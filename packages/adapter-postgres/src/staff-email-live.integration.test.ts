import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaffEmailCodeService } from '@nennbox/core';
import { createStaffEmailCodeStore } from './staff-email-codes.js';
import { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { migrate } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'generated staff auth schema and real email-code transactions',
  () => {
    let pool: Pool;
    const crypto = createStaffEmailCodeCrypto('a'.repeat(64));
    let now = new Date();
    const clientKey = 'c'.repeat(64);
    const emails: string[] = [];
    beforeAll(async () => {
      await migrate(url!);
      await runMigrations({ connectionString: url! });
      pool = new Pool({ connectionString: url!, max: 6 });
    });
    afterAll(async () => {
      if (!pool) return;
      for (const email of emails) {
        await pool.query(
          'delete from staff_session where account_id in (select id from staff_account where email=$1)',
          [email],
        );
        await pool.query('delete from staff_account where email=$1', [email]);
        await pool.query('delete from staff_email_challenge where email=$1', [
          email,
        ]);
        await pool.query('delete from staff_email_outbox where recipient=$1', [
          email,
        ]);
      }
      await pool.end();
    });
    const service = () =>
      createStaffEmailCodeService({
        store: createStaffEmailCodeStore(drizzle(pool)),
        crypto,
        now: () => now,
      });
    async function issue() {
      now = new Date();
      const email = randomUUID() + '@example.test';
      emails.push(email);
      expect(
        await service().request({ email, clientKey, locale: 'de' }),
      ).toEqual({ status: 'accepted' });
      const row = (
        await pool.query(
          'select * from staff_email_outbox where recipient=$1',
          [email],
        )
      ).rows[0]!;
      return {
        email,
        code: crypto.openDelivery(email, row.challenge_id, row.sealed_code),
      };
    }
    it('creates a hash-only proof and consumes exactly once under concurrent connections', async () => {
      const input = await issue();
      const stored = (
        await pool.query('select * from staff_email_challenge where email=$1', [
          input.email,
        ])
      ).rows[0]!;
      expect(stored.code_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(input.code);
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          service().redeem({ ...input, clientKey }),
        ),
      );
      expect(
        results.filter((result) => result.status === 'authenticated'),
      ).toHaveLength(1);
      expect(
        (
          await pool.query(
            'select count(*)::int as n from staff_account where email=$1',
            [input.email],
          )
        ).rows[0].n,
      ).toBe(1);
    });
    it('revokes only the presented session token and keeps other devices usable', async () => {
      const input = await issue();
      const result = await service().redeem({ ...input, clientKey });
      expect(result.status).toBe('authenticated');
      if (result.status !== 'authenticated')
        throw new Error('Expected email proof');
      const sessions = createStaffSessionRepository(drizzle(pool));
      const first = '1'.repeat(64),
        second = '2'.repeat(64);
      await sessions.create({
        accountId: result.account.id,
        tokenHash: first,
        now,
      });
      await sessions.create({
        accountId: result.account.id,
        tokenHash: second,
        now,
      });
      await sessions.revokeToken(first, now);
      const policy = {
        now: () => now,
        idleTimeoutMs: 43_200_000,
        absoluteTimeoutMs: 2_592_000_000,
      };
      expect(
        await sessions.authenticate({ tokenHash: first, ...policy }),
      ).toBeNull();
      expect(
        (await sessions.authenticate({ tokenHash: second, ...policy }))?.id,
      ).toBe(result.account.id);
    });
    it('reserves event/class scope without widening membership authority', async () => {
      const columns = await pool.query(
        "select column_name from information_schema.columns where table_name='organization_membership' and column_name in ('scope_kind','scope_id')",
      );
      expect(columns.rows.map((row) => row.column_name).sort()).toEqual([
        'scope_id',
        'scope_kind',
      ]);
    });
  },
);
