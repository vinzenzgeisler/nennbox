import { randomBytes, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createStaffPasswordRepository } from './staff-passwords.js';
import {
  createStaffPasswordCrypto,
  staffArgon2Options,
} from './staff-password-crypto.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const token = () => randomBytes(32).toString('hex');
const password = 'Verein am See seit 1987';
describe.skipIf(!url)('atomic password hash policy migration', () => {
  let pool: Pool;
  let legacy: string;
  const ids: string[] = [];
  const crypto = createStaffPasswordCrypto();
  beforeAll(async () => {
    await migrate(url!);
    pool = new Pool({ connectionString: url!, max: 4 });
    legacy = await hash(password, { ...staffArgon2Options, timeCost: 4 });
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
    await pool.end();
  });
  const store = () => createStaffPasswordRepository(drizzle(pool));
  async function fixture() {
    const account = await createStaffAccountRepository(
      drizzle(pool),
    ).createVerified({
      email: randomUUID() + '@example.test',
      displayName: 'Rehash',
      locale: 'de',
    });
    ids.push(account.id);
    const sessionTokenHash = token();
    await createStaffSessionRepository(drizzle(pool)).create({
      accountId: account.id,
      tokenHash: sessionTokenHash,
      now: new Date(),
    });
    expect(
      await store().set({
        accountId: account.id,
        sessionTokenHash,
        replacementSessionTokenHash: token(),
        passwordHash: legacy,
        now: () => new Date(),
      }),
    ).toBe('updated');
    return account;
  }
  const readHash = async (id: string) =>
    (
      await pool.query(
        'select password_hash from staff_password where account_id=$1',
        [id],
      )
    ).rows[0].password_hash as string;
  const rehash = vi.fn((secret: string) => crypto.hash(secret));
  const verify =
    (secret = password) =>
    async (stored: string | null) => {
      const verified = await crypto.verify(stored, secret);
      return verified && stored && crypto.needsRehash(stored)
        ? { verified, replacementHash: await rehash(secret) }
        : verified;
    };
  const signIn = (
    email: string,
    sessionTokenHash = token(),
    secret = password,
  ) =>
    store().signIn({
      email,
      sessionTokenHash,
      now: () => new Date(),
      verify: verify(secret),
    });

  it('accepts a valid t=4 hash and replaces it with the current policy', async () => {
    const account = await fixture();
    expect(crypto.needsRehash(legacy)).toBe(true);
    expect(await signIn(account.email)).toBe(true);
    const current = await readHash(account.id);
    expect(current).not.toBe(legacy);
    expect(crypto.needsRehash(current)).toBe(false);
    expect(await crypto.verify(current, password)).toBe(true);
  });
  it('does not migrate after a wrong password or unknown-account dummy verification', async () => {
    const account = await fixture();
    rehash.mockClear();
    expect(await signIn(account.email, token(), 'incorrect secret')).toBe(
      false,
    );
    expect(await readHash(account.id)).toBe(legacy);
    expect(await signIn(randomUUID() + '@example.test')).toBe(false);
    expect(rehash).not.toHaveBeenCalled();
  });
  it('serializes competing successful logins and rehashes only once', async () => {
    const account = await fixture();
    rehash.mockClear();
    expect(
      await Promise.all([signIn(account.email), signIn(account.email)]),
    ).toEqual([true, true]);
    expect(rehash).toHaveBeenCalledTimes(1);
    expect(crypto.needsRehash(await readHash(account.id))).toBe(false);
  });
  it('rolls back rehash when issuing the replacement session fails', async () => {
    const account = await fixture();
    const other = await fixture();
    const { rows } = await pool.query(
      'select token_hash from staff_session where account_id=$1 and revoked_at is null',
      [other.id],
    );
    await expect(signIn(account.email, rows[0].token_hash)).rejects.toThrow();
    expect(await readHash(account.id)).toBe(legacy);
    expect(
      (
        await pool.query(
          "select count(*)::int as n from staff_email_audit where account_id=$1 and action='password-authenticated'",
          [account.id],
        )
      ).rows[0].n,
    ).toBe(0);
  });
  it('leaves hash and sessions unchanged when rehash generation fails', async () => {
    const account = await fixture();
    const sessionTokenHash = token();
    await expect(
      store().signIn({
        email: account.email,
        sessionTokenHash,
        now: () => new Date(),
        verify: async (stored) => {
          expect(await crypto.verify(stored, password)).toBe(true);
          throw new Error('native rehash unavailable');
        },
      }),
    ).rejects.toThrow('native rehash unavailable');
    expect(await readHash(account.id)).toBe(legacy);
    expect(
      (
        await pool.query('select id from staff_session where token_hash=$1', [
          sessionTokenHash,
        ])
      ).rowCount,
    ).toBe(0);
  });
});
