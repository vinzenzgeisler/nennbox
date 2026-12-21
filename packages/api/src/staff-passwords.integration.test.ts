import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaffEmailCodeService } from '@nennbox/core';
import {
  createMembershipRepository,
  createPostgresRegistrationRateLimiter,
  createStaffAccountRepository,
  createStaffEmailCodeCrypto,
  createStaffEmailCodeStore,
  createStaffPasswordCrypto,
  createStaffPasswordRepository,
  createStaffPasswordRecovery,
  createStaffSessionRepository,
  migrate,
} from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { digestStaffToken } from './staff-auth.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const origin = 'https://password-integration.example.test';
const password = 'Verein am See seit 1987';
const replacement = 'Verein am Wald seit 2027';
const responseCookie = (response: Response) =>
  response.headers.get('set-cookie')?.split(';')[0] ?? '';

describe.skipIf(!url)('real password HTTP flow with PostgreSQL', () => {
  let pool: Pool;
  const accounts: string[] = [];
  const emails: string[] = [];
  const orgIds: string[] = [];
  const crypto = createStaffEmailCodeCrypto('d'.repeat(64));
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    pool = new Pool({ connectionString: url!, max: 6 });
  }, 60_000);
  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from organization where id=any($1::uuid[])', [
      orgIds,
    ]);
    await pool.query(
      "delete from user_identity where issuer='nennbox' and subject=any($1::text[])",
      [accounts],
    );
    await pool.query(
      'delete from staff_email_audit where account_id=any($1::uuid[])',
      [accounts],
    );
    await pool.query('delete from staff_account where id=any($1::uuid[])', [
      accounts,
    ]);
    await pool.query(
      'delete from staff_email_challenge where email=any($1::text[])',
      [emails],
    );
    await pool.query(
      'delete from staff_email_outbox where recipient=any($1::text[])',
      [emails],
    );
    await pool.end();
  });
  async function organization() {
    const id = randomUUID();
    await pool.query(
      "insert into organization(id,slug,name,timezone,locale) values($1,$2,'Password test','UTC','de')",
      [id, randomUUID()],
    );
    orgIds.push(id);
    return id;
  }
  function app(org: string) {
    const db = drizzle(pool);
    const now = () => new Date();
    return createApp(
      testDeps({
        config: { deploymentMode: 'community', organizationId: org },
        organizations: { getById: async () => null, update: async () => null },
        events: {
          listByOrganization: async () => [],
          getById: async () => null,
        },
        memberships: createMembershipRepository(db),
        staffEmailCode: {
          canonicalOrigin: origin,
          clientKey: crypto.clientKey,
          now,
          admission: createPostgresRegistrationRateLimiter(db),
          sessions: createStaffSessionRepository(db),
          service: createStaffEmailCodeService({
            store: createStaffEmailCodeStore(db),
            crypto,
            now,
          }),
          passwords: {
            crypto: createStaffPasswordCrypto(),
            store: createStaffPasswordRepository(db),
            recover: createStaffPasswordRecovery(db, crypto, now),
          },
        },
      }),
    );
  }
  async function fixture() {
    const first = await organization();
    const second = await organization();
    const account = await createStaffAccountRepository(
      drizzle(pool),
    ).createVerified({
      email: randomUUID() + '@example.test',
      displayName: 'Password test',
      locale: 'de',
    });
    accounts.push(account.id);
    emails.push(account.email);
    const identity = randomUUID();
    await pool.query(
      "insert into user_identity(id,issuer,subject,email,email_verified) values($1,'nennbox',$2,$3,true)",
      [identity, account.id, account.email],
    );
    await pool.query(
      "insert into organization_membership(organization_id,user_identity_id,role) values($1,$2,'viewer')",
      [first, identity],
    );
    const token = randomBytes(32).toString('base64url');
    await createStaffSessionRepository(drizzle(pool)).create({
      accountId: account.id,
      tokenHash: digestStaffToken(token),
      now: new Date(),
    });
    const firstApp = app(first);
    const secondApp = app(second);
    const request = (
      path: string,
      data?: unknown,
      cookie = '',
      address = '127.0.0.1',
      target = firstApp,
    ) =>
      target.request(
        path,
        {
          method: data === undefined ? 'GET' : 'POST',
          headers: {
            origin,
            'content-type': 'application/json',
            ...(cookie ? { cookie } : {}),
          },
          ...(data === undefined ? {} : { body: JSON.stringify(data) }),
        },
        { incoming: { socket: { remoteAddress: address } } },
      );
    return {
      firstApp,
      secondApp,
      request,
      account,
      cookie: '__Host-nennbox-session=' + token,
    };
  }
  it('sets, signs in, resets with a single-use code and never grants another tenant', async () => {
    const f = await fixture();
    expect(
      (await f.request('/auth/password', { password }, f.cookie)).status,
    ).toBe(204);
    const signedIn = await f.request('/auth/password/sign-in', {
      email: f.account.email,
      password,
    });
    expect(signedIn.status).toBe(204);
    const old = responseCookie(signedIn);
    expect((await f.request('/admin/session', undefined, old)).status).toBe(
      200,
    );
    expect(
      (
        await f.request(
          '/admin/session',
          undefined,
          old,
          '127.0.0.1',
          f.secondApp,
        )
      ).status,
    ).toBe(403);
    expect(
      (await f.request('/auth/email-code/request', { email: f.account.email }))
        .status,
    ).toBe(202);
    const delivery = await pool.query(
      'select challenge_id,sealed_code from staff_email_outbox where recipient=$1 order by expires_at desc limit 1',
      [f.account.email],
    );
    const row = delivery.rows[0]!;
    const code = crypto.openDelivery(
      f.account.email,
      row.challenge_id,
      row.sealed_code,
    );
    const reset = await f.request('/auth/password/reset', {
      email: f.account.email,
      code,
      password: replacement,
    });
    expect(reset.status).toBe(204);
    const fresh = responseCookie(reset);
    expect((await f.request('/auth/identity', undefined, old)).status).toBe(
      401,
    );
    expect(
      (await f.request('/auth/identity', undefined, f.cookie)).status,
    ).toBe(401);
    expect((await f.request('/admin/session', undefined, fresh)).status).toBe(
      200,
    );
    expect(
      (
        await f.request(
          '/admin/session',
          undefined,
          fresh,
          '127.0.0.1',
          f.secondApp,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.request('/auth/password/reset', {
          email: f.account.email,
          code,
          password,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await f.request('/auth/password/sign-in', {
          email: f.account.email,
          password,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await f.request('/auth/password/sign-in', {
          email: f.account.email,
          password: replacement,
        })
      ).status,
    ).toBe(204);
  });
  it('shares account limits across real API instances and leaves recovery independent', async () => {
    const f = await fixture();
    expect(
      (await f.request('/auth/password', { password }, f.cookie)).status,
    ).toBe(204);
    for (let i = 0; i < 6; i++) {
      const target = i % 2 ? f.secondApp : f.firstApp;
      const response = await f.request(
        '/auth/password/sign-in',
        { email: f.account.email.toUpperCase(), password: 'wrong credential' },
        '',
        '127.0.0.' + (i + 1),
        target,
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ status: 'invalid_credentials' });
    }
    expect(
      (
        await f.request(
          '/auth/password/sign-in',
          { email: f.account.email, password },
          '',
          '127.0.0.20',
        )
      ).status,
    ).toBe(401);
    expect(
      (await f.request('/auth/email-code/request', { email: f.account.email }))
        .status,
    ).toBe(202);
    const audits = await pool.query(
      "select count(*)::int as n from staff_email_audit where account_id=$1 and action='password-rejected'",
      [f.account.id],
    );
    expect(audits.rows[0]!.n).toBe(5);
  });
});
