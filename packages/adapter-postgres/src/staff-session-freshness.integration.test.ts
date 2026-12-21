import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createStaffPasswordRepository } from './staff-passwords.js';
import { createStaffPasswordCrypto } from './staff-password-crypto.js';
import { createStaffPasskeyRepository } from './staff-passkeys.js';
import { proveRegistrationSession } from './staff-passkey-registration-session.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const token = () => randomBytes(32).toString('hex');
const password = 'Verein am See seit 1987';
const t0 = new Date('2026-12-21T10:00:00Z');
const at = (seconds: number) => new Date(+t0 + seconds * 1000);

describe.skipIf(!url)(
  'authentication freshness across cookie rotations',
  () => {
    let pool: Pool;
    let passwordHash: string;
    const ids: string[] = [];
    const crypto = createStaffPasswordCrypto();
    beforeAll(async () => {
      await migrate(url!);
      pool = new Pool({ connectionString: url!, max: 4 });
      passwordHash = await crypto.hash(password);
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

    it.each(['password', 'generic'] as const)(
      '%s rotation at t+299 and repeated rotations never renew sign-in or inline proof',
      async (kind) => {
        for (const inline of [false, true]) {
          const db = drizzle(pool);
          const sessions = createStaffSessionRepository(db);
          const passwords = createStaffPasswordRepository(db);
          const passkeys = createStaffPasskeyRepository(db);
          const account = await createStaffAccountRepository(db).createVerified(
            {
              email: randomUUID() + '@example.test',
              displayName: 'Freshness',
              locale: 'de',
            },
          );
          ids.push(account.id);
          let current = token();
          await sessions.create({
            accountId: account.id,
            tokenHash: current,
            now: inline ? at(-600) : t0,
          });
          if (inline)
            await db.transaction((tx) =>
              proveRegistrationSession(tx, account.id, current, t0),
            );
          const change = (source: string, replacement: string, now: Date) =>
            passwords.set({
              accountId: account.id,
              sessionTokenHash: source,
              replacementSessionTokenHash: replacement,
              passwordHash,
              now: () => now,
            });
          const configured = token();
          expect(await change(current, configured, t0)).toBe('updated');
          current = configured;
          // Both a single t+299 rotation and the repeated case have the same deadline.
          for (const seconds of [150, 299]) {
            const replacement = token();
            if (kind === 'password')
              expect(await change(current, replacement, at(seconds))).toBe(
                'updated',
              );
            else {
              const { rows } = await pool.query(
                'select id from staff_session where token_hash=$1',
                [current],
              );
              expect(
                await sessions.rotate({
                  accountId: account.id,
                  sessionId: rows[0].id,
                  tokenHash: replacement,
                  now: at(seconds),
                }),
              ).not.toBeNull();
            }
            current = replacement;
            const { rows } = await pool.query(
              'select authenticated_at,proven_at from staff_session where token_hash=$1',
              [current],
            );
            expect(rows[0].authenticated_at).toEqual(t0);
            expect(rows[0].proven_at).toBeNull();
          }
          const pending = token();
          expect(
            await passkeys.createRegistrationChallenge({
              accountId: account.id,
              sessionTokenHash: current,
              tokenHash: pending,
              challenge: 'challenge',
              now: at(299),
            }),
          ).toBe(true);
          expect(
            await passkeys.createRegistrationChallenge({
              accountId: account.id,
              sessionTokenHash: current,
              tokenHash: token(),
              challenge: 'challenge',
              now: at(301),
            }),
          ).toBe('reauthentication_required');
          const verify = vi.fn();
          expect(
            await passkeys.completeRegistration({
              accountId: account.id,
              sessionTokenHash: current,
              tokenHash: pending,
              name: 'Device',
              now: () => at(301),
              verify,
            }),
          ).toEqual({ status: 'reauthentication_required' });
          expect(verify).not.toHaveBeenCalled();
          expect(await change(current, token(), at(301))).toBe(
            'reauthentication_required',
          );
          expect(await change(current, token(), at(601))).toBe(
            'reauthentication_required',
          );
          // Genuine password authentication, unlike rotation, starts a new window.
          const login = token();
          expect(
            await passwords.signIn({
              email: account.email,
              sessionTokenHash: login,
              now: () => at(301),
              verify: (hash) => crypto.verify(hash, password),
            }),
          ).toBe(true);
          expect(
            await passkeys.createRegistrationChallenge({
              accountId: account.id,
              sessionTokenHash: login,
              tokenHash: token(),
              challenge: 'fresh-login',
              now: at(302),
            }),
          ).toBe(true);
          expect(await change(login, token(), at(302))).toBe('updated');
        }
      },
      30_000,
    );

    it('fails closed for legacy sessions and their rotations without explicit proof', async () => {
      const db = drizzle(pool);
      const account = await createStaffAccountRepository(db).createVerified({
        email: randomUUID() + '@example.test',
        displayName: 'Legacy',
        locale: 'de',
      });
      ids.push(account.id);
      const original = token();
      const session = await createStaffSessionRepository(db).create({
        accountId: account.id,
        tokenHash: original,
        now: t0,
      });
      await pool.query(
        'update staff_session set authenticated_at=null where token_hash=$1',
        [original],
      );
      const replacement = token();
      await createStaffSessionRepository(db).rotate({
        accountId: account.id,
        sessionId: session!.id,
        tokenHash: replacement,
        now: at(299),
      });
      for (const sessionTokenHash of [original, replacement]) {
        expect(
          await createStaffPasskeyRepository(db).createRegistrationChallenge({
            accountId: account.id,
            sessionTokenHash,
            tokenHash: token(),
            challenge: 'legacy',
            now: at(299),
          }),
        ).toBe('reauthentication_required');
      }
    });
  },
);
