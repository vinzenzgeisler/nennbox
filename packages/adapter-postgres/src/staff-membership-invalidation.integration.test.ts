import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  staffSessionPolicy,
  type MembershipRole,
} from '@nennbox/core';
import { migrate } from './database-service.js';
import { createStaffAccountRepository } from './staff-accounts.js';
import { createStaffSessionRepository } from './staff-sessions.js';
import { createMembershipRepository } from './memberships.js';
import { createTeamRepository } from './team.js';
import { createStaffSessionPolicyRepository } from './staff-session-policy.js';
import {
  organizations,
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const hash = () => randomUUID().replaceAll('-', '').repeat(2);

describe.skipIf(!url)(
  'PostgreSQL membership privilege-boundary session invalidation',
  () => {
    let pool: Pool;
    const orgIds: string[] = [],
      userIds: string[] = [],
      accountIds: string[] = [];
    beforeAll(async () => {
      await migrate(url!);
      pool = new Pool({ connectionString: url!, max: 4 });
    }, 60_000);
    afterAll(async () => {
      if (!pool) return;
      try {
        await pool.query(
          'delete from organization where id = any($1::uuid[])',
          [orgIds],
        );
        await pool.query(
          'delete from user_identity where id = any($1::uuid[])',
          [userIds],
        );
        await pool.query(
          'delete from staff_email_audit where account_id = any($1::uuid[])',
          [accountIds],
        );
        await pool.query(
          'delete from staff_account where id = any($1::uuid[])',
          [accountIds],
        );
      } finally {
        await pool.end();
      }
    });
    const db = () => drizzle(pool);
    const sessions = () => createStaffSessionRepository(db());
    const team = () => createTeamRepository(db());
    const authenticate = (tokenHash: string) =>
      sessions().authenticate({
        tokenHash,
        now: () => new Date(),
        ...staffSessionPolicy,
      });

    async function seed(role: MembershipRole = 'office') {
      const database = db();
      const [org] = await database
        .insert(organizations)
        .values({
          slug: 'session-boundary-' + randomUUID(),
          name: 'Session boundary',
          timezone: 'Europe/Berlin',
          locale: 'de',
        })
        .returning();
      orgIds.push(org!.id);
      const admin = {
        issuer: 'https://issuer.example.test',
        subject: randomUUID(),
      };
      const [adminUser] = await database
        .insert(userIdentities)
        .values(admin)
        .returning();
      userIds.push(adminUser!.id);
      await database.insert(organizationMemberships).values({
        organizationId: org!.id,
        userIdentityId: adminUser!.id,
        role: 'admin',
      });
      const account = await createStaffAccountRepository(
        database,
      ).createVerified({
        email: randomUUID() + '@example.test',
        displayName: 'Member',
        locale: 'de',
      });
      accountIds.push(account.id);
      const identity = {
        issuer: 'nennbox',
        subject: account.id,
        email: account.email,
        emailVerified: true,
      };
      const [user] = await database
        .insert(userIdentities)
        .values(identity)
        .returning();
      userIds.push(user!.id);
      await database.insert(organizationMemberships).values({
        organizationId: org!.id,
        userIdentityId: user!.id,
        role,
      });
      const ctx = createRequestContext({
        organizationId: organizationId(org!.id),
        deploymentMode: 'community',
        subject: admin,
        permissions: permissionsForRole('admin'),
        capabilities: new Set(),
        correlationId: randomUUID(),
      });
      const tokens = [hash(), hash()];
      for (const tokenHash of tokens)
        expect(
          await sessions().create({
            accountId: account.id,
            tokenHash,
            now: new Date(),
          }),
        ).not.toBeNull();
      return { org: org!.id, ctx, account, identity, userId: user!.id, tokens };
    }

    it.each([
      ['office', 'viewer'],
      ['viewer', 'admin'],
    ] as const)(
      'revokes every device on role change from %s to %s before new authority is used',
      async (before, after) => {
        const f = await seed(before);
        await createStaffSessionPolicyRepository(db(), f.org).update(
          {
            idleTimeoutMs: 30 * 86_400_000,
            absoluteTimeoutMs: 90 * 86_400_000,
          },
          'policy-test',
        );
        const unaffected = await seed();
        await team().change(f.ctx, f.userId, { kind: 'role', role: after });
        for (const tokenHash of f.tokens)
          expect(await authenticate(tokenHash)).toBeNull();
        expect(
          await sessions().listActive(f.account.id, () => new Date()),
        ).toEqual([]);
        for (const tokenHash of unaffected.tokens)
          expect((await authenticate(tokenHash))?.id).toBe(
            unaffected.account.id,
          );
        const permissions = await createMembershipRepository(
          db(),
        ).resolvePermissions(f.identity, organizationId(f.org));
        expect(permissions).toEqual(permissionsForRole(after));
        const fresh = hash();
        await sessions().create({
          accountId: f.account.id,
          tokenHash: fresh,
          now: new Date(),
        });
        expect((await authenticate(fresh))?.id).toBe(f.account.id);
        const audit = await pool.query(
          "select session_id from staff_email_audit where account_id=$1 and action='session-revoked'",
          [f.account.id],
        );
        expect(audit.rows).toHaveLength(2);
        expect(new Set(audit.rows.map((row) => row.session_id)).size).toBe(2);
      },
    );

    it('disabling membership removes permissions and reactivation never resurrects any old session', async () => {
      const f = await seed();
      await team().change(f.ctx, f.userId, {
        kind: 'status',
        status: 'disabled',
      });
      for (const tokenHash of f.tokens)
        expect(await authenticate(tokenHash)).toBeNull();
      const memberships = createMembershipRepository(db());
      expect(
        await memberships.resolvePermissions(f.identity, organizationId(f.org)),
      ).toEqual(new Set());
      // An account remains usable without membership; reactivation is another boundary.
      const whileDisabled = hash();
      await sessions().create({
        accountId: f.account.id,
        tokenHash: whileDisabled,
        now: new Date(),
      });
      expect((await authenticate(whileDisabled))?.id).toBe(f.account.id);
      await team().change(f.ctx, f.userId, {
        kind: 'status',
        status: 'active',
      });
      for (const tokenHash of [...f.tokens, whileDisabled])
        expect(await authenticate(tokenHash)).toBeNull();
      expect(
        await memberships.resolvePermissions(f.identity, organizationId(f.org)),
      ).toEqual(permissionsForRole('office'));
    });

    it('does not revoke devices for unchanged role or status', async () => {
      const f = await seed();
      await team().change(f.ctx, f.userId, { kind: 'role', role: 'office' });
      await team().change(f.ctx, f.userId, {
        kind: 'status',
        status: 'active',
      });
      for (const tokenHash of f.tokens)
        expect((await authenticate(tokenHash))?.id).toBe(f.account.id);
      expect(
        (
          await pool.query(
            "select id from staff_email_audit where account_id=$1 and action='session-revoked'",
            [f.account.id],
          )
        ).rows,
      ).toEqual([]);
    });

    it('rejects cross-tenant membership mutations without revoking the target account devices', async () => {
      const a = await seed(),
        b = await seed();
      await expect(
        team().change(a.ctx, b.userId, { kind: 'role', role: 'viewer' }),
      ).rejects.toMatchObject({ code: 'not_found' });
      await expect(
        team().change(a.ctx, b.userId, { kind: 'status', status: 'disabled' }),
      ).rejects.toMatchObject({ code: 'not_found' });
      for (const tokenHash of b.tokens)
        expect((await authenticate(tokenHash))?.id).toBe(b.account.id);
      expect(
        await createMembershipRepository(db()).resolvePermissions(
          b.identity,
          organizationId(b.org),
        ),
      ).toEqual(permissionsForRole('office'));
    });

    it('a change in one tenant invalidates deployment-wide sessions but leaves other tenant roles intact', async () => {
      const a = await seed(),
        b = await seed();
      await db().insert(organizationMemberships).values({
        organizationId: b.org,
        userIdentityId: a.userId,
        role: 'viewer',
      });
      await team().change(a.ctx, a.userId, { kind: 'role', role: 'admin' });
      for (const tokenHash of a.tokens)
        expect(await authenticate(tokenHash)).toBeNull();
      expect(
        await createMembershipRepository(db()).resolvePermissions(
          a.identity,
          organizationId(b.org),
        ),
      ).toEqual(permissionsForRole('viewer'));
      for (const tokenHash of b.tokens)
        expect((await authenticate(tokenHash))?.id).toBe(b.account.id);
    });

    it('does not confuse an external identity with a built-in account sharing its subject', async () => {
      const f = await seed();
      const [external] = await db()
        .insert(userIdentities)
        .values({
          issuer: 'https://external.example.test',
          subject: f.account.id,
        })
        .returning();
      userIds.push(external!.id);
      await db().insert(organizationMemberships).values({
        organizationId: f.org,
        userIdentityId: external!.id,
        role: 'office',
      });
      await team().change(f.ctx, external!.id, {
        kind: 'status',
        status: 'disabled',
      });
      for (const tokenHash of f.tokens)
        expect((await authenticate(tokenHash))?.id).toBe(f.account.id);
    });
  },
);
