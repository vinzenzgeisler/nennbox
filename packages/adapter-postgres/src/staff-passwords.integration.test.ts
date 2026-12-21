import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { staffSessionPolicy } from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createStaffPasswordRepository } from './staff-passwords.js';
import { createStaffPasswordCrypto } from './staff-password-crypto.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const tokenHash = () => randomBytes(32).toString('hex');
const password = 'Verein am See seit 1987';

describe.skipIf(!url)(
  'staff password persistence and session boundaries',
  () => {
    let pool: Pool;
    let encoded: string;
    const ids: string[] = [];
    const crypto = createStaffPasswordCrypto();
    beforeAll(async () => {
      await migrate(url!);
      pool = new Pool({ connectionString: url!, max: 6 });
      encoded = await crypto.hash(password);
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
    const sessions = () => createStaffSessionRepository(drizzle(pool));
    const authenticate = (hash: string) =>
      sessions().authenticate({
        tokenHash: hash,
        now: () => new Date(),
        ...staffSessionPolicy,
      });
    async function fixture(age = 0) {
      const account = await createStaffAccountRepository(
        drizzle(pool),
      ).createVerified({
        email: randomUUID() + '@example.test',
        displayName: 'Password test',
        locale: 'de',
      });
      ids.push(account.id);
      const hash = tokenHash();
      await sessions().create({
        accountId: account.id,
        tokenHash: hash,
        now: new Date(Date.now() - age),
      });
      return { account, hash };
    }
    const set = (id: string, hash: string) =>
      store().set({
        accountId: id,
        sessionTokenHash: hash,
        replacementSessionTokenHash: tokenHash(),
        passwordHash: encoded,
        now: () => new Date(),
      });

    it('is optional and cannot be set with an old or foreign session', async () => {
      const first = await fixture();
      const other = await fixture();
      expect(await store().configured(first.account.id)).toBe(false);
      expect(await set(first.account.id, other.hash)).toBe(
        'reauthentication_required',
      );
      const old = await fixture(5 * 60_000);
      expect(await set(old.account.id, old.hash)).toBe(
        'reauthentication_required',
      );
      expect(await set(first.account.id, first.hash)).toBe('updated');
      expect(await store().configured(first.account.id)).toBe(true);
      expect(await store().configured(other.account.id)).toBe(false);
      expect(await authenticate(other.hash)).not.toBeNull();
    });

    it('fails closed at five minutes and after session revocation', async () => {
      const f = await fixture();
      await pool.query(
        "update staff_session set proven_at=now()-interval '5 minutes', created_at=now()-interval '10 minutes', authenticated_at=now()-interval '10 minutes' where token_hash=$1",
        [f.hash],
      );
      expect(await set(f.account.id, f.hash)).toBe('reauthentication_required');
      await pool.query(
        'update staff_session set proven_at=now() where token_hash=$1',
        [f.hash],
      );
      expect(await set(f.account.id, f.hash)).toBe('updated');
      await sessions().revokeToken(f.hash, new Date());
      expect(await set(f.account.id, f.hash)).toBe('reauthentication_required');
    });

    it('verifies wrong/unset/unknown credentials through the same callback', async () => {
      const f = await fixture();
      await set(f.account.id, f.hash);
      const wrongHash = tokenHash();
      const wrong = vi.fn((hash: string | null) =>
        crypto.verify(hash, 'An incorrect secret'),
      );
      expect(
        await store().signIn({
          email: f.account.email,
          sessionTokenHash: wrongHash,
          now: () => new Date(),
          verify: wrong,
        }),
      ).toBe(false);
      expect(wrong).toHaveBeenCalledExactlyOnceWith(encoded);
      expect(await authenticate(wrongHash)).toBeNull();
      for (const email of [
        (await fixture()).account.email,
        randomUUID() + '@example.test',
      ]) {
        const verify = vi.fn((hash: string | null) =>
          crypto.verify(hash, password),
        );
        expect(
          await store().signIn({
            email,
            sessionTokenHash: tokenHash(),
            now: () => new Date(),
            verify,
          }),
        ).toBe(false);
        expect(verify).toHaveBeenCalledExactlyOnceWith(null);
      }
      const signedIn = tokenHash();
      expect(
        await store().signIn({
          email: f.account.email.toUpperCase(),
          sessionTokenHash: signedIn,
          now: () => new Date(),
          verify: (hash) => crypto.verify(hash, password),
        }),
      ).toBe(true);
      expect((await authenticate(signedIn))?.id).toBe(f.account.id);
      const audits = await pool.query(
        'select * from staff_email_audit where account_id=$1',
        [f.account.id],
      );
      expect(JSON.stringify(audits.rows)).not.toContain(password);
      expect(JSON.stringify(audits.rows)).not.toContain(encoded);
    });

    it('resets atomically, revoking every old device but no other account', async () => {
      const f = await fixture();
      const other = await fixture();
      await set(f.account.id, f.hash);
      const second = tokenHash();
      await sessions().create({
        accountId: f.account.id,
        tokenHash: second,
        now: new Date(),
      });
      const replacement = tokenHash();
      const changed = await crypto.hash('Neuer Zugang am See seit 2027');
      expect(
        await store().reset({
          accountId: f.account.id,
          passwordHash: changed,
          sessionTokenHash: replacement,
          now: () => new Date(),
        }),
      ).toBe(true);
      expect(await authenticate(f.hash)).toBeNull();
      expect(await authenticate(second)).toBeNull();
      expect((await authenticate(replacement))?.id).toBe(f.account.id);
      expect((await authenticate(other.hash))?.id).toBe(other.account.id);
      expect(
        await store().signIn({
          email: f.account.email,
          sessionTokenHash: tokenHash(),
          now: () => new Date(),
          verify: (hash) => crypto.verify(hash, password),
        }),
      ).toBe(false);
      expect(
        await store().signIn({
          email: f.account.email,
          sessionTokenHash: tokenHash(),
          now: () => new Date(),
          verify: (hash) =>
            crypto.verify(hash, 'Neuer Zugang am See seit 2027'),
        }),
      ).toBe(true);
    });

    it('rolls back password and revocation when replacement insertion fails', async () => {
      const f = await fixture();
      const other = await fixture();
      await set(f.account.id, f.hash);
      const active = tokenHash();
      await sessions().create({
        accountId: f.account.id,
        tokenHash: active,
        now: new Date(),
      });
      const changed = await crypto.hash('Noch ein neuer sicherer Zugang');
      await expect(
        store().reset({
          accountId: f.account.id,
          passwordHash: changed,
          sessionTokenHash: other.hash,
          now: () => new Date(),
        }),
      ).rejects.toThrow();
      expect((await authenticate(active))?.id).toBe(f.account.id);
      expect(
        await store().signIn({
          email: f.account.email,
          sessionTokenHash: tokenHash(),
          now: () => new Date(),
          verify: (hash) => crypto.verify(hash, password),
        }),
      ).toBe(true);
    });

    it('rotates on change, revokes old devices and rolls back a colliding replacement', async () => {
      const f = await fixture();
      const other = await fixture();
      const replacement = tokenHash();
      await expect(
        store().set({
          accountId: f.account.id,
          sessionTokenHash: f.hash,
          replacementSessionTokenHash: other.hash,
          passwordHash: encoded,
          now: () => new Date(),
        }),
      ).rejects.toThrow();
      expect(await store().configured(f.account.id)).toBe(false);
      expect((await authenticate(f.hash))?.id).toBe(f.account.id);
      expect(
        await store().set({
          accountId: f.account.id,
          sessionTokenHash: f.hash,
          replacementSessionTokenHash: replacement,
          passwordHash: encoded,
          now: () => new Date(),
        }),
      ).toBe('updated');
      expect(await authenticate(f.hash)).toBeNull();
      expect((await authenticate(replacement))?.id).toBe(f.account.id);
      expect((await authenticate(other.hash))?.id).toBe(other.account.id);
      expect(
        await store().set({
          accountId: f.account.id,
          sessionTokenHash: f.hash,
          replacementSessionTokenHash: tokenHash(),
          passwordHash: encoded,
          now: () => new Date(),
        }),
      ).toBe('reauthentication_required');
    });

    it('does not re-enable disabled accounts through password sign-in or reset', async () => {
      const f = await fixture();
      await set(f.account.id, f.hash);
      await createStaffAccountRepository(drizzle(pool)).disable(
        f.account.id,
        new Date(),
      );
      const verify = vi.fn((hash: string | null) =>
        crypto.verify(hash, password),
      );
      expect(
        await store().signIn({
          email: f.account.email,
          sessionTokenHash: tokenHash(),
          now: () => new Date(),
          verify,
        }),
      ).toBe(false);
      expect(verify).toHaveBeenCalledExactlyOnceWith(null);
      expect(
        await store().reset({
          accountId: f.account.id,
          passwordHash: encoded,
          sessionTokenHash: tokenHash(),
          now: () => new Date(),
        }),
      ).toBe(false);
      expect(await store().configured(f.account.id)).toBe(false);
    });
  },
);
