import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStaffEmailCodeService,
  createStaffPasskeyService,
  type StaffPasskeyCrypto,
} from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createStaffPasskeyRepository } from './staff-passkeys.js';
import { createStaffEmailCodeStore } from './staff-email-codes.js';
import { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const hash = () => digest(token());

describe.skipIf(!url)('session-bound inline staff step-up persistence', () => {
  let pool: Pool;
  const accounts: string[] = [];
  const emails: string[] = [];
  const crypto = createStaffEmailCodeCrypto('a'.repeat(64));
  let now = new Date();
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    pool = new Pool({ connectionString: url!, max: 6 });
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    await pool.query(
      'delete from staff_email_audit where account_id = any($1::uuid[])',
      [accounts],
    );
    await pool.query('delete from staff_account where id = any($1::uuid[])', [
      accounts,
    ]);
    await pool.query(
      'delete from staff_email_challenge where email = any($1::text[])',
      [emails],
    );
    await pool.query(
      'delete from staff_email_outbox where recipient = any($1::text[])',
      [emails],
    );
    await pool.end();
  });
  const db = () => drizzle(pool);
  async function fixture(age = 10 * 60_000) {
    now = new Date();
    const account = await createStaffAccountRepository(db()).createVerified({
      email: randomUUID() + '@example.test',
      displayName: 'Step-up',
      locale: 'de',
    });
    accounts.push(account.id);
    emails.push(account.email);
    const original = new Date(+now - age);
    const sessions = createStaffSessionRepository(db());
    const a = hash();
    const b = hash();
    await sessions.create({
      accountId: account.id,
      tokenHash: a,
      now: original,
    });
    await sessions.create({
      accountId: account.id,
      tokenHash: b,
      now: original,
    });
    const store = createStaffPasskeyRepository(db());
    const emailService = (sessionTokenHash?: string) =>
      createStaffEmailCodeService({
        store: createStaffEmailCodeStore(
          db(),
          sessionTokenHash
            ? {
                accountId: account.id,
                sessionTokenHash,
                now: () => now,
              }
            : undefined,
        ),
        crypto,
        now: () => now,
      });
    const clientKey = hash();
    const emailInput = { email: account.email, clientKey };
    const registration = (sessionTokenHash: string) =>
      store.createRegistrationChallenge({
        accountId: account.id,
        sessionTokenHash,
        tokenHash: hash(),
        challenge: token(),
        now,
      });
    const issue = async () => {
      await emailService(a).request({ ...emailInput, locale: 'de' });
      const { rows } = await pool.query(
        'select * from staff_email_outbox where recipient=$1',
        [account.email],
      );
      return crypto.openDelivery(
        account.email,
        rows[0].challenge_id,
        rows[0].sealed_code,
      );
    };
    return {
      account,
      original,
      sessions,
      a,
      b,
      store,
      emailService,
      emailInput,
      registration,
      issue,
    };
  }

  it('accepts a sign-in younger than five minutes without any additional proof', async () => {
    const f = await fixture(299_000);
    expect(await f.registration(f.a)).toBe(true);
    now = new Date(+f.original + 300_000);
    expect(await f.registration(f.a)).toBe('reauthentication_required');
  });

  it('consumes email proof once for exactly its session, without changing token or creation time', async () => {
    const f = await fixture();
    expect(await f.registration(f.a)).toBe('reauthentication_required');
    const code = await f.issue();
    expect(
      (await f.emailService(f.b).redeem({ ...f.emailInput, code })).status,
    ).toBe('invalid_code');
    expect(
      (await f.emailService().redeem({ ...f.emailInput, code })).status,
    ).toBe('invalid_code');
    const results = await Promise.all(
      [0, 1].map(() => f.emailService(f.a).redeem({ ...f.emailInput, code })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([
      'authenticated',
      'invalid_code',
    ]);
    expect(await f.registration(f.a)).toBe(true);
    expect(await f.registration(f.b)).toBe('reauthentication_required');
    const { rows } = await pool.query(
      'select * from staff_session where account_id=$1 order by token_hash',
      [f.account.id],
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.created_at).toEqual(f.original);
      expect(row.revoked_at).toBeNull();
      expect(row.proven_at).toEqual(row.token_hash === f.a ? now : null);
    }
    now = new Date(+now + 300_000);
    expect(await f.registration(f.a)).toBe('reauthentication_required');
  });

  it('does not refresh a session revoked while the mail proof was pending', async () => {
    const f = await fixture();
    const code = await f.issue();
    await f.sessions.revokeToken(f.a, now);
    expect(
      (await f.emailService(f.a).redeem({ ...f.emailInput, code })).status,
    ).toBe('invalid_code');
    expect(await f.registration(f.a)).toBe('reauthentication_required');
    const { rows } = await pool.query(
      'select proven_at from staff_session where token_hash=$1',
      [f.a],
    );
    expect(rows[0].proven_at).toBeNull();
  });

  it('uses an existing passkey only for the bound session and never issues a new session', async () => {
    const f = await fixture();
    const enrollToken = hash();
    const freshSession = hash();
    await f.sessions.create({
      accountId: f.account.id,
      tokenHash: freshSession,
      now,
    });
    await f.store.createRegistrationChallenge({
      accountId: f.account.id,
      sessionTokenHash: freshSession,
      tokenHash: enrollToken,
      challenge: token(),
      now,
    });
    const credentialId = token();
    const registered = await f.store.completeRegistration({
      accountId: f.account.id,
      sessionTokenHash: freshSession,
      tokenHash: enrollToken,
      name: 'Existing',
      now: () => now,
      verify: async () => ({
        verified: true,
        credential: {
          id: credentialId,
          publicKey: new Uint8Array([1]),
          counter: 0,
        },
        deviceType: 'multiDevice',
      }),
    });
    expect(registered.status).toBe('registered');
    const service = createStaffPasskeyService({
      store: f.store,
      rpID: 'app.test',
      origin: 'https://app.test',
      issueToken: token,
      digestToken: digest,
      now: () => now,
      crypto: {
        authenticationOptions: async (input: { challenge: string }) => ({
          challenge: input.challenge,
        }),
        verifyAuthentication: async () => ({ verified: true, newCounter: 1 }),
      } as unknown as StaffPasskeyCrypto,
    });
    const options = await service.authenticationOptions({
      accountId: f.account.id,
      sessionTokenHash: f.a,
    });
    const response = { id: credentialId } as Parameters<
      typeof service.verifyAuthentication
    >[0]['response'];
    const request = {
      challengeToken: options.challengeToken,
      response,
      sessionTokenHash: f.a,
      stepUp: { accountId: f.account.id },
    };
    expect(
      (
        await service.verifyAuthentication({
          ...request,
          sessionTokenHash: f.b,
        })
      ).status,
    ).toBe('invalid');
    const signedIn = { ...request };
    delete (signedIn as { stepUp?: unknown }).stepUp;
    expect((await service.verifyAuthentication(signedIn)).status).toBe(
      'invalid',
    );
    expect((await service.verifyAuthentication(request)).status).toBe(
      'authenticated',
    );
    expect((await service.verifyAuthentication(request)).status).toBe(
      'invalid',
    );
    expect(await f.registration(f.a)).toBe(true);
    expect(await f.registration(f.b)).toBe('reauthentication_required');
    const { rows } = await pool.query(
      'select * from staff_session where account_id=$1',
      [f.account.id],
    );
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.token_hash === f.a).created_at).toEqual(
      f.original,
    );
    expect(rows.find((row) => row.token_hash === f.a).proven_at).toEqual(now);
    expect(rows.every((row) => row.revoked_at === null)).toBe(true);
  });
});
