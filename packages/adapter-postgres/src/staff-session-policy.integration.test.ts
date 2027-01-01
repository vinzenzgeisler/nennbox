import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStaffSessionIdentityProvider,
  staffSessionPolicy,
} from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffSessionPolicyRepository } from './staff-session-policy.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const day = 86_400_000;
describe.skipIf(!url)('migrated club session policy', () => {
  let pool: Pool;
  const orgIds: string[] = [],
    accountIds: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    pool = new Pool({ connectionString: url! });
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from organization where id = any($1::uuid[])', [
      orgIds,
    ]);
    await pool.query(
      'delete from staff_email_audit where account_id = any($1::uuid[])',
      [accountIds],
    );
    await pool.query('delete from staff_account where id = any($1::uuid[])', [
      accountIds,
    ]);
    await pool.end();
  });
  async function seed() {
    const org = randomUUID();
    orgIds.push(org);
    await pool.query(
      "insert into organization (id,slug,name,timezone,locale) values ($1,$2,'Policy test','Europe/Berlin','de')",
      [org, org],
    );
    const db = drizzle(pool);
    const settings = createStaffSessionPolicyRepository(db, org);
    const account = await createStaffAccountRepository(db).createVerified({
      email: randomUUID() + '@session486.test',
      displayName: 'Session policy',
      locale: 'de',
    });
    accountIds.push(account.id);
    const sessions = createStaffSessionRepository(db, settings.get);
    let now = new Date('2027-01-01T00:00:00Z');
    const tokenHash = randomUUID().replaceAll('-', '').repeat(2);
    const session = await sessions.create({
      accountId: account.id,
      tokenHash,
      now,
    });
    const provider = createStaffSessionIdentityProvider({
      sessions,
      sessionPolicy: settings.get,
      now: () => now,
      digestToken: async () => tokenHash,
    });
    return {
      org,
      settings,
      sessions,
      account,
      session,
      tokenHash,
      provider,
      at(days: number) {
        now = new Date(Date.parse('2027-01-01T00:00:00Z') + days * day);
      },
    };
  }
  it('migrates defaults additively and enforces the database upper bound', async () => {
    const f = await seed();
    expect(await f.settings.get()).toEqual(staffSessionPolicy);
    const result = await pool.query(
      'insert into staff_session_policy (organization_id) values ($1) returning *',
      [f.org],
    );
    expect(result.rows[0]).toMatchObject({
      idle_timeout_hours: 168,
      absolute_timeout_days: 30,
    });
    const session = await pool.query(
      'select remember_me from staff_session where id=$1',
      [f.session!.id],
    );
    expect(session.rows[0].remember_me).toBe(true);
    await expect(
      pool.query(
        'update staff_session_policy set absolute_timeout_days=91 where organization_id=$1',
        [f.org],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
  it('re-reads club settings for existing sessions, slides idle time, and audits only the owning club', async () => {
    const f = await seed(),
      other = await seed();
    f.at(6);
    expect((await f.provider.verify('a'.repeat(43))).subject).toBe(
      f.account.id,
    );
    f.at(12);
    expect((await f.provider.verify('a'.repeat(43))).subject).toBe(
      f.account.id,
    );
    await f.settings.update(
      { idleTimeoutMs: day, absoluteTimeoutMs: 30 * day },
      'admin',
    );
    f.at(13);
    await expect(f.provider.verify('a'.repeat(43))).rejects.toMatchObject({
      code: 'unauthorized',
    });
    expect(await other.settings.get()).toEqual(staffSessionPolicy);
    const audit = await pool.query(
      'select actor,after_values from organization_audit where organization_id=$1',
      [f.org],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].actor).toBe('admin');
  });
  it('never extends absolute expiry even with recent use and a ninety-day policy', async () => {
    const f = await seed();
    await f.settings.update(
      { idleTimeoutMs: 30 * day, absoluteTimeoutMs: 90 * day },
      'admin',
    );
    for (const days of [20, 40, 60, 80, 89]) {
      f.at(days);
      await f.provider.verify('a'.repeat(43));
    }
    f.at(90);
    await expect(f.provider.verify('a'.repeat(43))).rejects.toMatchObject({
      code: 'unauthorized',
    });
  });
  it('persists device opt-out, preserves it on rotation, and never revives a revoked device', async () => {
    const f = await seed();
    await f.sessions.restrictToShortSession!(f.tokenHash);
    const replacement = randomUUID().replaceAll('-', '').repeat(2);
    const rotated = await f.sessions.rotate({
      accountId: f.account.id,
      sessionId: f.session!.id,
      tokenHash: replacement,
      now: new Date('2027-01-01T00:00:00Z'),
    });
    expect(rotated?.rememberMe).toBe(false);
    expect(
      await f.sessions.authenticate({
        tokenHash: replacement,
        now: () => new Date('2027-01-01T12:00:00Z'),
        ...staffSessionPolicy,
      }),
    ).toBeNull();
    expect(
      await f.sessions.listActive(
        f.account.id,
        () => new Date('2027-01-01T12:00:00Z'),
      ),
    ).toEqual([]);
    await f.sessions.revokeToken(replacement, new Date('2027-01-01T01:00:00Z'));
    expect(
      await f.sessions.authenticate({
        tokenHash: replacement,
        now: () => new Date('2027-01-01T02:00:00Z'),
        ...staffSessionPolicy,
      }),
    ).toBeNull();
  });
});
