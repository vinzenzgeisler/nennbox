import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool, type PoolClient } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaffEmailCodeService } from '@nennbox/core';
import {
  createMembershipRepository,
  createStaffEmailCodeCrypto,
  createStaffEmailCodeStore,
  createStaffSessionRepository,
  migrate,
} from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';
import { digestStaffToken } from './staff-auth.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const setupToken = 'S'.repeat(40);
const origin = 'https://auth-race.example.test';
const cookieFor = (token: string) => '__Host-nennbox-session=' + token;
const responseCookie = (response: Response) =>
  response.headers.get('set-cookie')?.split(';')[0] ?? '';

describe.skipIf(!url)('real HTTP staff-auth races with PostgreSQL', () => {
  let pool: Pool;
  const crypto = createStaffEmailCodeCrypto('a'.repeat(64));
  const emails: string[] = [];
  const orgIds: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    pool = new Pool({ connectionString: url!, max: 8 });
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    for (const id of orgIds)
      await pool.query('delete from organization where id=$1', [id]);
    for (const email of emails) {
      await pool.query(
        "delete from user_identity where issuer='nennbox' and subject in (select id::text from staff_account where email=$1)",
        [email],
      );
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

  async function organization() {
    const id = randomUUID();
    await pool.query(
      "insert into organization (id,slug,name,timezone,locale) values ($1,$2,'Auth race','UTC','de')",
      [id, randomUUID()],
    );
    orgIds.push(id);
    return id;
  }

  function fixture(client: PoolClient, orgId: string, address: string) {
    const db = drizzle(client);
    let offset = 0;
    const now = () => new Date(Date.now() + offset);
    const sessions = createStaffSessionRepository(db);
    const app = createApp(
      testDeps({
        config: { deploymentMode: 'community', organizationId: orgId },
        organizations: { getById: async () => null, update: async () => null },
        events: {
          listByOrganization: async () => [],
          getById: async () => null,
        },
        // Only the Drizzle query/transaction surface is used; keep this fixture
        // on its reserved backend rather than allowing a Pool to switch clients.
        memberships: createMembershipRepository(
          db as unknown as Parameters<typeof createMembershipRepository>[0],
        ),
        staffEmailCode: {
          canonicalOrigin: origin,
          setupToken,
          now,
          clientKey: crypto.clientKey,
          admission: createInMemoryRegistrationRateLimiter(),
          sessions,
          service: createStaffEmailCodeService({
            store: createStaffEmailCodeStore(db),
            crypto,
            now,
          }),
        },
      }),
    );
    const post = (path: string, body: unknown, cookie = '') =>
      app.request(
        path,
        {
          method: 'POST',
          headers: {
            origin,
            'content-type': 'application/json',
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(body),
        },
        { incoming: { socket: { remoteAddress: address } } },
      );
    async function issue(email: string) {
      expect((await post('/auth/email-code/request', { email })).status).toBe(
        202,
      );
      const { rows } = await pool.query(
        'select challenge_id,sealed_code from staff_email_outbox where recipient=$1 order by expires_at desc limit 1',
        [email],
      );
      expect(rows).toHaveLength(1);
      const row = rows[0]!;
      return {
        email,
        code: crypto.openDelivery(email, row.challenge_id, row.sealed_code),
      };
    }
    const identity = (cookie: string) =>
      app.request('/auth/identity', { headers: { cookie } });
    const admin = (cookie: string) =>
      app.request('/admin/session', { headers: { cookie } });
    return {
      post,
      issue,
      identity,
      admin,
      sessions,
      advance: () => {
        offset += 61_000;
      },
      now,
    };
  }

  // Observe actual blocked backends, not timing assumptions or a mocked service.
  async function waitBlocked(pids: number[], guardPid: number) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const { rows } = await pool.query(
        'with recursive waits(origin,pid) as (select pid,pid from pg_stat_activity where pid=any($1::int[]) union select w.origin,b.pid from waits w cross join lateral unnest(pg_blocking_pids(w.pid)) b(pid)) select distinct origin from waits where pid=$2',
        [pids, guardPid],
      );
      if (rows.length === pids.length) return;
      await delay(10);
    }
    throw new Error(
      'Both real HTTP transactions must queue behind the held database lock',
    );
  }

  it('serializes distinct setup claims and revokes every pre-grant session of only the winner', async () => {
    const orgId = await organization();
    const first = await pool.connect(),
      second = await pool.connect(),
      guard = await pool.connect();
    let pending: Promise<Response[]> | undefined;
    try {
      const fixtures = [
        fixture(first, orgId, '127.0.0.2'),
        fixture(second, orgId, '127.0.0.3'),
      ];
      const candidates = [];
      for (const f of fixtures) {
        const email = randomUUID() + '@example.test';
        emails.push(email);
        const login = await f.post(
          '/auth/email-code/redeem',
          await f.issue(email),
        );
        expect(login.status).toBe(204);
        const oldCookie = responseCookie(login);
        const accountId = (
          await pool.query('select id from staff_account where email=$1', [
            email,
          ])
        ).rows[0]!.id;
        // A second device is not presented at setup: revoking only its cookie is insufficient.
        const otherToken = randomBytes(32).toString('base64url');
        expect(
          await f.sessions.create({
            accountId,
            tokenHash: digestStaffToken(otherToken),
            now: f.now(),
          }),
        ).not.toBeNull();
        expect((await f.identity(oldCookie)).status).toBe(200);
        f.advance();
        candidates.push({
          f,
          email,
          oldCookie,
          otherCookie: cookieFor(otherToken),
          proof: await f.issue(email),
          accountId,
        });
      }
      const pids = [];
      for (const client of [first, second])
        pids.push(
          (await client.query('select pg_backend_pid() as pid')).rows[0]!.pid,
        );
      await guard.query('begin');
      const guardPid = (await guard.query('select pg_backend_pid() as pid'))
        .rows[0]!.pid;
      await guard.query(
        'select pg_advisory_xact_lock(hashtextextended($1, 0))',
        ['nennbox.membership.bootstrap:' + orgId],
      );
      // Separate apps and dedicated physical connections emulate two API instances.
      pending = Promise.all(
        candidates.map(({ f, proof, oldCookie }) =>
          f.post('/auth/setup', { token: setupToken, ...proof }, oldCookie),
        ),
      );
      await waitBlocked(pids, guardPid);
      await guard.query('commit');
      const responses = await pending;
      expect(responses.map((r) => r.status).sort()).toEqual([204, 401]);
      const winnerIndex = responses.findIndex((r) => r.status === 204);
      const winner = candidates[winnerIndex]!,
        loser = candidates[1 - winnerIndex]!;
      const freshCookie = responseCookie(responses[winnerIndex]!);
      expect(freshCookie).toMatch(/^__Host-nennbox-session=/);
      expect(responseCookie(responses[1 - winnerIndex]!)).toBe('');
      const memberships = await pool.query(
        'select m.role,i.subject from organization_membership m join user_identity i on i.id=m.user_identity_id where m.organization_id=$1',
        [orgId],
      );
      expect(memberships.rows).toEqual([
        { role: 'admin', subject: winner.accountId },
      ]);
      expect((await winner.f.admin(freshCookie)).status).toBe(200);
      expect((await loser.f.identity(loser.oldCookie)).status).toBe(200);
      expect((await loser.f.admin(loser.oldCookie)).status).toBe(403);
      // Regression P2-01: no old credential may inherit the newly granted admin role.
      expect((await winner.f.identity(winner.oldCookie)).status).toBe(401);
      expect((await winner.f.identity(winner.otherCookie)).status).toBe(401);
      const active = await pool.query(
        'select count(*)::int as n from staff_session where account_id=$1 and revoked_at is null',
        [winner.accountId],
      );
      expect(active.rows[0]!.n).toBe(1);
      const claimed = await pool.query(
        "select account_id from staff_email_audit where action='setup-claimed' and organization_id=$1",
        [orgId],
      );
      expect(claimed.rows).toEqual([{ account_id: winner.accountId }]);
      const revocations = await pool.query(
        "select session_id from staff_email_audit where action='session-revoked' and account_id=$1",
        [winner.accountId],
      );
      expect(revocations.rows).toHaveLength(2);
      expect(new Set(revocations.rows.map((row) => row.session_id)).size).toBe(
        2,
      );
    } finally {
      await guard.query('rollback');
      await Promise.allSettled(pending ? [pending] : []);
      first.release();
      second.release();
      guard.release();
    }
  }, 20_000);

  it('issues exactly one session for concurrent HTTP redemption of the same real code', async () => {
    const orgId = await organization();
    const first = await pool.connect(),
      second = await pool.connect(),
      guard = await pool.connect();
    let pending: Promise<Response[]> | undefined;
    try {
      const a = fixture(first, orgId, '127.0.0.4'),
        b = fixture(second, orgId, '127.0.0.5');
      const email = randomUUID() + '@example.test';
      emails.push(email);
      const proof = await a.issue(email);
      const pids = [];
      for (const client of [first, second])
        pids.push(
          (await client.query('select pg_backend_pid() as pid')).rows[0]!.pid,
        );
      await guard.query('begin');
      const guardPid = (await guard.query('select pg_backend_pid() as pid'))
        .rows[0]!.pid;
      const challengeLock = createHash('sha256')
        .update(email)
        .digest()
        .readInt32BE(0);
      await guard.query('select pg_advisory_xact_lock(24802,$1)', [
        challengeLock,
      ]);
      pending = Promise.all([
        a.post('/auth/email-code/redeem', proof),
        b.post('/auth/email-code/redeem', proof),
      ]);
      await waitBlocked(pids, guardPid);
      await guard.query('commit');
      const responses = await pending;
      expect(responses.map((r) => r.status).sort()).toEqual([204, 401]);
      const success = responses.find((r) => r.status === 204)!;
      const rejected = responses.find((r) => r.status === 401)!;
      expect(responseCookie(rejected)).toBe('');
      expect((await a.identity(responseCookie(success))).status).toBe(200);
      expect((await a.post('/auth/email-code/redeem', proof)).status).toBe(401);
      const { rows } = await pool.query(
        'select count(*)::int as n from staff_session s join staff_account a on a.id=s.account_id where a.email=$1',
        [email],
      );
      expect(rows[0]!.n).toBe(1);
    } finally {
      await guard.query('rollback');
      await Promise.allSettled(pending ? [pending] : []);
      first.release();
      second.release();
      guard.release();
    }
  }, 20_000);
});
