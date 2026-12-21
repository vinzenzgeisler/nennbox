import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaffEmailCodeService } from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';
import { createStaffEmailCodeStore } from './staff-email-codes.js';
import { createStaffPasswordRecovery } from './staff-password-recovery.js';
import { createStaffPasswordCrypto } from './staff-password-crypto.js';
import { createStaffPasswordRepository } from './staff-passwords.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const hash = () => randomBytes(32).toString('hex');
describe.skipIf(!url)('atomic staff password mail recovery', () => {
  let pool: Pool;
  let encoded: string;
  const ids: string[] = [];
  const emails: string[] = [];
  const crypto = createStaffEmailCodeCrypto('c'.repeat(64));
  const now = () => new Date();
  const db = () => drizzle(pool);
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    pool = new Pool({ connectionString: url!, max: 6 });
    encoded = await createStaffPasswordCrypto().hash(
      'Recovery at the lake 1987',
    );
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    await pool.query(
      'delete from staff_email_audit where account_id=any($1::uuid[])',
      [ids],
    );
    await pool.query('delete from staff_account where id=any($1::uuid[])', [
      ids,
    ]);
    await pool.query(
      'delete from staff_email_outbox where recipient=any($1::text[])',
      [emails],
    );
    await pool.query(
      'delete from staff_email_challenge where email=any($1::text[])',
      [emails],
    );
    await pool.end();
  });
  async function fixture(bound = false) {
    const account = await createStaffAccountRepository(db()).createVerified({
      email: randomUUID() + '@example.test',
      displayName: 'Recovery',
      locale: 'de',
    });
    ids.push(account.id);
    emails.push(account.email);
    const sessionTokenHash = hash();
    await createStaffPasswordRepository(db()).reset({
      accountId: account.id,
      passwordHash: encoded,
      sessionTokenHash,
      now,
    });
    const service = createStaffEmailCodeService({
      store: createStaffEmailCodeStore(
        db(),
        bound ? { accountId: account.id, sessionTokenHash, now } : undefined,
      ),
      crypto,
      now,
    });
    const clientKey = hash();
    await service.request({ email: account.email, clientKey, locale: 'de' });
    const { rows } = await pool.query(
      'select challenge_id,sealed_code from staff_email_outbox where recipient=$1',
      [account.email],
    );
    const code = crypto.openDelivery(
      account.email,
      rows[0].challenge_id,
      rows[0].sealed_code,
    );
    const input = {
      email: account.email,
      code,
      clientKey,
      passwordHash: encoded,
      sessionTokenHash: hash(),
    };
    return { account, service, sessionTokenHash, input };
  }
  it('rolls back code consumption, credentials and revocation when issuance fails', async () => {
    const f = await fixture();
    const recovery = createStaffPasswordRecovery(db(), crypto, now);
    await expect(
      recovery({ ...f.input, sessionTokenHash: f.sessionTokenHash }),
    ).rejects.toThrow();
    const challenge = await pool.query(
      'select consumed_at from staff_email_challenge where email=$1',
      [f.account.email],
    );
    expect(challenge.rows[0].consumed_at).toBeNull();
    const sessions = await pool.query(
      'select revoked_at from staff_session where token_hash=$1',
      [f.sessionTokenHash],
    );
    expect(sessions.rows[0].revoked_at).toBeNull();
    const credential = await pool.query(
      'select password_hash from staff_password where account_id=$1',
      [f.account.id],
    );
    expect(credential.rows[0].password_hash).toBe(encoded);
    expect(await recovery(f.input)).toBe(true);
    expect(await recovery({ ...f.input, sessionTokenHash: hash() })).toBe(
      false,
    );
  });
  it('commits exactly one simultaneous recovery and one replacement session', async () => {
    const f = await fixture();
    const recovery = createStaffPasswordRecovery(db(), crypto, now);
    const outcomes = await Promise.all([
      recovery(f.input),
      recovery({ ...f.input, sessionTokenHash: hash() }),
    ]);
    expect(outcomes.sort()).toEqual([false, true]);
    const sessions = await pool.query(
      'select token_hash,revoked_at from staff_session where account_id=$1',
      [f.account.id],
    );
    expect(sessions.rows.filter((row) => row.revoked_at === null)).toHaveLength(
      1,
    );
    expect(
      sessions.rows.find((row) => row.token_hash === f.sessionTokenHash)
        .revoked_at,
    ).not.toBeNull();
  });
  it('never accepts a session-bound step-up code as a recovery code', async () => {
    const f = await fixture(true);
    expect(await createStaffPasswordRecovery(db(), crypto, now)(f.input)).toBe(
      false,
    );
    expect((await f.service.redeem(f.input)).status).toBe('authenticated');
  });
});
