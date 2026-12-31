import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { runMigrations } from 'graphile-worker';
import { afterAll, beforeAll } from 'vitest';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  staticCanonicalOrigin,
  type ExternalIdentity,
} from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import {
  events,
  organizations,
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';
import { emailOutbox } from './mail-schema.js';
import { createTeamRepository } from './team.js';
import { deriveTeamInvitationToken } from './team-token.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
const tokenKey = 'c'.repeat(64);
export function inviteScopeFixtures() {
  let connection: Awaited<ReturnType<typeof createDatabase>>;
  const orgIds: string[] = [],
    identities: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    connection = await createDatabase(url!);
  }, 60_000);
  afterAll(async () => {
    if (!connection) return;
    try {
      await connection.db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const id of orgIds) {
          await tx.delete(events).where(eq(events.organizationId, id));
          await tx.delete(organizations).where(eq(organizations.id, id));
        }
        for (const id of identities)
          await tx.delete(userIdentities).where(eq(userIdentities.id, id));
      });
    } finally {
      await connection.pool.end();
    }
  });
  const repo = () =>
    createTeamRepository(connection.db, {
      tokenKey,
      canonicalOrigin: staticCanonicalOrigin('https://invite-scope.test'),
    });
  async function seed() {
    const [organization] = await connection.db
      .insert(organizations)
      .values({
        slug: 'scope-' + randomUUID(),
        name: 'Scope club',
        timezone: 'UTC',
        locale: 'de',
      })
      .returning();
    orgIds.push(organization!.id);
    const person: ExternalIdentity = {
      issuer: 'scope-test',
      subject: randomUUID(),
      email: 'scope-admin-' + randomUUID() + '@example.test',
      emailVerified: true,
    };
    const [identity] = await connection.db
      .insert(userIdentities)
      .values(person)
      .returning();
    identities.push(identity!.id);
    await connection.db.insert(organizationMemberships).values({
      organizationId: organization!.id,
      userIdentityId: identity!.id,
      role: 'admin',
    });
    const ctx = createRequestContext({
      deploymentMode: 'community',
      organizationId: organizationId(organization!.id),
      subject: person,
      permissions: permissionsForRole('admin'),
      capabilities: new Set(),
      correlationId: randomUUID(),
    });
    const eventRows = await connection.db
      .insert(events)
      .values(
        ['first', 'second'].map((slug) => ({
          organizationId: organization!.id,
          slug,
          name: slug,
          startsOn: '2031-01-01',
          endsOn: '2031-01-01',
        })),
      )
      .returning();
    return {
      ctx,
      person,
      identity: identity!,
      events: eventRows,
      org: organization!.id,
    };
  }
  async function invite(
    f: Awaited<ReturnType<typeof seed>>,
    eventIds?: string[],
  ) {
    const identity: ExternalIdentity = {
      issuer: 'scope-test',
      subject: randomUUID(),
      email: 'scope-invite-' + randomUUID() + '@example.test',
      emailVerified: true,
    };
    const id = await repo().invite(f.ctx, {
      email: identity.email!,
      role: 'admin',
      ...(eventIds !== undefined ? { eventIds } : {}),
    });
    const rows = await connection.db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.organizationId, f.org));
    const mail = rows.find((row) =>
      row.idempotencyKey.startsWith('team:' + id + ':'),
    )!;
    return {
      id,
      identity,
      token: deriveTeamInvitationToken(
        tokenKey,
        mail.variables.invitationNonce!,
      ),
    };
  }
  async function redeem(
    f: Awaited<ReturnType<typeof seed>>,
    invitation: Awaited<ReturnType<typeof invite>>,
  ) {
    await repo().redeem(
      { ...f.ctx, subject: invitation.identity },
      invitation.identity,
      invitation.token,
    );
    const [user] = await connection.db
      .select()
      .from(userIdentities)
      .where(
        and(
          eq(userIdentities.issuer, invitation.identity.issuer),
          eq(userIdentities.subject, invitation.identity.subject),
        ),
      );
    identities.push(user!.id);
    return user!;
  }

  return {
    seed,
    invite,
    redeem,
    repo,
    get connection() {
      return connection;
    },
  };
}
