import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { organizationId, staffSessionPolicy } from '@nennbox/core';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createMembershipRepository } from './memberships.js';
import { migrate } from './database-service.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('first admin privilege boundary', () => {
  let pool: Pool;
  const org = randomUUID(),
    email = randomUUID() + '@example.test';
  let accountId: string;
  beforeAll(async () => {
    await migrate(url!);
    pool = new Pool({ connectionString: url!, max: 3 });
    await pool.query(
      "insert into organization (id,slug,name,timezone,locale) values ($1,$2,'Setup','Europe/Berlin','de')",
      [org, org],
    );
  });
  afterAll(async () => {
    if (!pool) return;
    await pool.query(
      'delete from organization_membership where organization_id=$1',
      [org],
    );
    await pool.query('delete from organization where id=$1', [org]);
    if (accountId)
      await pool.query(
        "delete from user_identity where issuer='nennbox' and subject=$1",
        [accountId],
      );
    await pool.query('delete from staff_account where email=$1', [email]);
    await pool.end();
  });
  it('invalidates every pre-grant device before exposing admin rights and audits the committed grant', async () => {
    const db = drizzle(pool),
      now = new Date();
    const account = await createStaffAccountRepository(db).createVerified({
      email,
      displayName: 'Setup',
      locale: 'de',
    });
    accountId = account.id;
    const sessions = createStaffSessionRepository(db);
    const old = ['a'.repeat(64), 'b'.repeat(64)];
    for (const tokenHash of old)
      await sessions.create({ accountId, tokenHash, now });
    const identity = {
      issuer: 'nennbox',
      subject: accountId,
      email,
      emailVerified: true,
    };
    const permissions = await createMembershipRepository(db).resolvePermissions(
      identity,
      organizationId(org),
      { issuer: 'nennbox', subject: accountId },
    );
    expect(permissions.has('role:admin')).toBe(true);
    for (const tokenHash of old)
      expect(
        await sessions.authenticate({
          tokenHash,
          now: () => new Date(),
          ...staffSessionPolicy,
        }),
      ).toBeNull();
    const fresh = 'c'.repeat(64);
    expect(
      await sessions.create({ accountId, tokenHash: fresh, now: new Date() }),
    ).not.toBeNull();
    expect(
      (
        await sessions.authenticate({
          tokenHash: fresh,
          now: () => new Date(),
          ...staffSessionPolicy,
        })
      )?.id,
    ).toBe(accountId);
    await sessions.revokeToken(fresh, new Date());
    const audit = (
      await pool.query(
        'select action, account_id, session_id, organization_id from staff_email_audit where account_id=$1 order by occurred_at',
        [accountId],
      )
    ).rows;
    expect(audit.filter((row) => row.action === 'session-issued')).toHaveLength(
      3,
    );
    expect(
      audit.filter((row) => row.action === 'session-revoked'),
    ).toHaveLength(3);
    expect(audit.filter((row) => row.action === 'setup-claimed')).toEqual([
      expect.objectContaining({ organization_id: org }),
    ]);
    expect(
      audit
        .filter(
          (row) =>
            row.action === 'session-issued' || row.action === 'session-revoked',
        )
        .every((row) => row.session_id),
    ).toBe(true);
  });
});
