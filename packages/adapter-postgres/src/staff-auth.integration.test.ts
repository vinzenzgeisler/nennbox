import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { staffSessionPolicy } from '@nennbox/core';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { staffAccounts, staffSessions } from './staff-auth-schema.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const now = new Date('2026-12-01T10:00:00Z');
const hash = () => randomUUID().replaceAll('-', '').repeat(2);

/**
 * Isolated SQL fixture only: no production migration/journal or shared table writes.
 * Tests DB row-lock semantics; generated-schema integration is covered separately
 * by staff-email-live.integration.test.ts. Never run on a production DB.
 */
describe.skipIf(!url)(
  'staff auth PostgreSQL persistence and serialized races',
  () => {
    const schema = 'staff_test_' + randomUUID().replaceAll('-', '');
    let admin: Pool;
    let pool: Pool;
    beforeAll(async () => {
      admin = new Pool({ connectionString: url!, max: 1 });
      await admin.query('create schema ' + schema);
      pool = new Pool({
        connectionString: url!,
        max: 4,
        options:
          '-c search_path=' +
          schema +
          ' -c lock_timeout=5000 -c statement_timeout=10000',
      });
      await pool.query(`
      create table staff_account (
        id uuid primary key default gen_random_uuid(), email text not null unique,
        display_name text not null, locale text not null,
        status text not null default 'active' check (status in ('active','disabled')),
        created_at timestamptz not null default now()
      );
      create table staff_session (
        id uuid primary key default gen_random_uuid(),
        account_id uuid not null references staff_account(id) on delete cascade,
        token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
        user_agent text, proven_at timestamptz, authenticated_at timestamptz,
        remember_me boolean not null default true,
        created_at timestamptz not null, last_seen_at timestamptz not null,
        revoked_at timestamptz,
        check (isfinite(created_at) and isfinite(last_seen_at) and created_at <= last_seen_at)
      );
      create index on staff_session(account_id);
      create table staff_email_audit (
        id uuid primary key default gen_random_uuid(), action text not null,
        outcome text not null, occurred_at timestamptz not null,
        account_id uuid, session_id uuid, organization_id uuid
      );
    `);
    });
    afterAll(async () => {
      await pool?.end();
      if (admin) {
        await admin.query('drop schema if exists ' + schema + ' cascade');
        await admin.end();
      }
    });
    const seed = async () => {
      const db = drizzle(pool);
      const accounts = createStaffAccountRepository(db);
      const sessions = createStaffSessionRepository(db);
      const account = await accounts.createVerified({
        email: randomUUID() + '@example.test',
        displayName: 'Staff',
        locale: 'de',
      });
      const tokenHash = hash();
      const session = (await sessions.create({
        accountId: account.id,
        tokenHash,
        now,
      }))!;
      return { db, accounts, sessions, account, session, tokenHash };
    };
    const authenticate = (tokenHash: string, time = now) => ({
      tokenHash,
      now: () => time,
      ...staffSessionPolicy,
    });

    it('persists verified accounts and independent devices without any memberships', async () => {
      const f = await seed();
      const another = await f.sessions.create({
        accountId: f.account.id,
        tokenHash: hash(),
        now,
      });
      expect(another!.id).not.toBe(f.session.id);
      expect(await f.sessions.authenticate(authenticate(f.tokenHash))).toEqual(
        f.account,
      );
      await f.sessions.revoke(f.account.id, f.session.id, now);
      expect(
        await f.sessions.authenticate(authenticate(f.tokenHash)),
      ).toBeNull();
      expect(
        await f.sessions.authenticate(authenticate(another!.tokenHash)),
      ).toEqual(f.account);
    });

    it('does not upsert a disabled account through verified email creation', async () => {
      const f = await seed();
      await f.accounts.disable(f.account.id, now);
      await expect(
        f.accounts.createVerified({
          email: f.account.email.toUpperCase(),
          displayName: 'Overwrite',
          locale: 'en',
        }),
      ).rejects.toThrow();
      expect(
        await f.db
          .select()
          .from(staffAccounts)
          .where(eq(staffAccounts.id, f.account.id)),
      ).toMatchObject([
        { displayName: 'Staff', status: 'disabled', locale: 'de' },
      ]);
      expect(
        await f.sessions.create({
          accountId: f.account.id,
          tokenHash: hash(),
          now,
        }),
      ).toBeNull();
    });

    it('rotates atomically, rejects replay and rolls back revocation on a duplicate digest', async () => {
      const f = await seed();
      const other = await seed();
      await expect(
        f.sessions.rotate({
          accountId: f.account.id,
          sessionId: f.session.id,
          tokenHash: other.tokenHash,
          now,
        }),
      ).rejects.toThrow();
      expect(await f.sessions.authenticate(authenticate(f.tokenHash))).toEqual(
        f.account,
      );
      const replacement = hash();
      expect(
        await f.sessions.rotate({
          accountId: f.account.id,
          sessionId: f.session.id,
          tokenHash: replacement,
          now,
        }),
      ).not.toBeNull();
      expect(
        await f.sessions.authenticate(authenticate(f.tokenHash)),
      ).toBeNull();
      expect(await f.sessions.authenticate(authenticate(replacement))).toEqual(
        f.account,
      );
      expect(
        await f.sessions.rotate({
          accountId: f.account.id,
          sessionId: f.session.id,
          tokenHash: hash(),
          now,
        }),
      ).toBeNull();
    });

    it('qualifies rotation/revocation by account, including foreign session IDs', async () => {
      const a = await seed(),
        b = await seed();
      await a.sessions.revoke(a.account.id, b.session.id, now);
      expect(
        await a.sessions.rotate({
          accountId: a.account.id,
          sessionId: b.session.id,
          tokenHash: hash(),
          now,
        }),
      ).toBeNull();
      expect(await b.sessions.authenticate(authenticate(b.tokenHash))).toEqual(
        b.account,
      );
    });

    it('enforces exact idle/absolute expiry across touches without resetting creation', async () => {
      const f = await seed();
      let time = now.getTime();
      const end = time + staffSessionPolicy.absoluteTimeoutMs;
      while (time + 11 * 3600000 < end) {
        time += 11 * 3600000;
        expect(
          await f.sessions.authenticate(
            authenticate(f.tokenHash, new Date(time)),
          ),
        ).toEqual(f.account);
      }
      expect(
        await f.sessions.authenticate(authenticate(f.tokenHash, new Date(end))),
      ).toBeNull();
      const [row] = await f.db
        .select()
        .from(staffSessions)
        .where(eq(staffSessions.id, f.session.id));
      expect(row!.createdAt).toEqual(now);
      const idle = await seed();
      expect(
        await idle.sessions.authenticate(
          authenticate(
            idle.tokenHash,
            new Date(now.getTime() + staffSessionPolicy.idleTimeoutMs),
          ),
        ),
      ).toBeNull();
    });

    // Observe real lock waiters rather than depending on scheduler timing/sleeps.
    async function waitBlocked(pid: number) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const result = await pool.query(
          'select cardinality(pg_blocking_pids($1)) > 0 as blocked',
          [pid],
        );
        if (result.rows[0].blocked) return;
        await pause(10);
      }
      throw new Error('Expected PostgreSQL row-lock waiter');
    }

    it.each(['idle', 'absolute'] as const)(
      'rejects %s expiry reached while waiting for the account lock',
      async (kind) => {
        const f = await seed();
        const guard = await pool.connect(),
          reader = await pool.connect();
        let time = now;
        let read: Promise<unknown> | undefined;
        try {
          if (kind === 'absolute')
            await pool.query(
              'update staff_session set created_at=$1, authenticated_at=$1 where id=$2',
              [
                new Date(
                  now.getTime() - staffSessionPolicy.absoluteTimeoutMs + 1000,
                ),
                f.session.id,
              ],
            );
          await guard.query('begin');
          await guard.query(
            'select id from staff_account where id=$1 for update',
            [f.account.id],
          );
          const pid = (await reader.query('select pg_backend_pid() as pid'))
            .rows[0].pid;
          read = createStaffSessionRepository(drizzle(reader)).authenticate({
            ...authenticate(f.tokenHash),
            now: () => time,
          });
          void read.catch(() => {});
          await waitBlocked(pid);
          time = new Date(
            now.getTime() +
              (kind === 'idle' ? staffSessionPolicy.idleTimeoutMs : 1000),
          );
          await guard.query('commit');
          expect(await read).toBeNull();
        } finally {
          await guard.query('rollback');
          await Promise.allSettled([read]);
          guard.release();
          reader.release();
        }
      },
    );

    it.each(['revoke', 'disable', 'rotate', 'revokeAll'] as const)(
      '%s winning the account lock prevents a queued authentication from accepting the old token',
      async (operation) => {
        const f = await seed();
        const guard = await pool.connect(),
          writer = await pool.connect(),
          reader = await pool.connect();
        let write: Promise<unknown> | undefined,
          read: Promise<unknown> | undefined;
        try {
          const writerPid = (
            await writer.query('select pg_backend_pid() as pid')
          ).rows[0].pid;
          const readerPid = (
            await reader.query('select pg_backend_pid() as pid')
          ).rows[0].pid;
          await guard.query('begin');
          await guard.query(
            'select id from staff_account where id=$1 for update',
            [f.account.id],
          );
          const sessions = createStaffSessionRepository(drizzle(writer));
          write =
            operation === 'disable'
              ? createStaffAccountRepository(drizzle(writer)).disable(
                  f.account.id,
                  now,
                )
              : operation === 'rotate'
                ? sessions.rotate({
                    accountId: f.account.id,
                    sessionId: f.session.id,
                    tokenHash: hash(),
                    now,
                  })
                : operation === 'revokeAll'
                  ? sessions.revokeAll(f.account.id, now)
                  : sessions.revoke(f.account.id, f.session.id, now);
          // Keep failure handled even while awaiting PostgreSQL's observable queue.
          void write.catch(() => {});
          await waitBlocked(writerPid);
          read = createStaffSessionRepository(drizzle(reader)).authenticate(
            authenticate(f.tokenHash),
          );
          void read.catch(() => {});
          await waitBlocked(readerPid);
          await guard.query('commit');
          await write;
          expect(await read).toBeNull();
          expect(
            await f.sessions.authenticate(authenticate(f.tokenHash)),
          ).toBeNull();
        } finally {
          await guard.query('rollback');
          await Promise.allSettled([write, read]);
          guard.release();
          writer.release();
          reader.release();
        }
      },
    );

    it('authentication winning first cannot resurrect a later revocation or account disable', async () => {
      const f = await seed();
      expect(await f.sessions.authenticate(authenticate(f.tokenHash))).toEqual(
        f.account,
      );
      await f.accounts.disable(f.account.id, now);
      expect(
        await f.sessions.authenticate(authenticate(f.tokenHash)),
      ).toBeNull();
      const rows = await f.db
        .select()
        .from(staffSessions)
        .where(eq(staffSessions.accountId, f.account.id));
      expect(rows.every((row) => row.revokedAt !== null)).toBe(true);
    });
  },
);
