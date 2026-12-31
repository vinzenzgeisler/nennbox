import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { events } from './schema/organization.js';
import { teamInvitations } from './team-schema.js';
import {
  membershipEventScopes,
  teamInvitationEvents,
} from './team-event-schema.js';
import { createMembershipRepository } from './memberships.js';
import { resolveAccessEvent } from './event-access.js';
import { inviteScopeFixtures } from './invite-event-scope-test-support.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('invitation event-scope PostgreSQL contract', () => {
  const fixtures = inviteScopeFixtures();
  const { seed, invite, redeem, repo } = fixtures;
  it('rejects foreign organization events in invitations and composite foreign keys', async () => {
    const a = await seed(),
      b = await seed();
    await expect(invite(a, [b.events[0]!.id])).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(invite(a, [])).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(
      invite(a, [a.events[0]!.id, a.events[0]!.id]),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      fixtures.connection.db.insert(membershipEventScopes).values({
        organizationId: a.org,
        userIdentityId: a.identity.id,
        eventId: b.events[0]!.id,
      }),
    ).rejects.toThrow();
    const invitation = await invite(a);
    await expect(
      fixtures.connection.db.insert(teamInvitationEvents).values({
        organizationId: a.org,
        invitationId: invitation.id,
        eventId: b.events[0]!.id,
      }),
    ).rejects.toThrow();
    expect(
      await resolveAccessEvent(fixtures.connection.db, a.ctx, {
        kind: 'event',
        id: b.events[0]!.id,
      }),
    ).toBeNull();
    expect(
      await resolveAccessEvent(fixtures.connection.db, a.ctx, {
        kind: 'event',
        id: a.events[0]!.id,
      }),
    ).toBe(a.events[0]!.id);
  });
  it('copies selected events atomically and never grants scoped administrators organization authority', async () => {
    const f = await seed();
    const eventIds = f.events.map((event) => event.id);
    const invitation = await invite(f, eventIds);
    // Before acceptance only the names of the assigned events are presented.
    const info = await repo().lookup(f.ctx, invitation.token);
    expect([...(info?.eventNames ?? [])].sort()).toEqual(
      f.events.map((event) => event.name).sort(),
    );
    const listed = await repo().list(f.ctx);
    expect(
      listed.invitations.find((row) => row.scopeKind === 'event')?.events,
    ).toHaveLength(eventIds.length);
    const user = await redeem(f, invitation);
    const memberships = createMembershipRepository(fixtures.connection.db);
    expect([
      ...(await memberships.resolvePermissions(
        invitation.identity,
        f.ctx.organizationId,
      )),
    ]).toEqual([]);
    const grant = await memberships.resolveEventGrant!(
      invitation.identity,
      f.ctx.organizationId,
    );
    expect([...(grant?.eventIds ?? [])].sort()).toEqual([...eventIds].sort());
    expect(grant?.permissions.has('role:admin')).toBe(true);
    expect(grant?.permissions.has('organization:update')).toBe(false);
    expect(
      await memberships.recordSignIn!(
        invitation.identity,
        f.ctx.organizationId,
      ),
    ).toBe(true);
    const scoped = { ...f.ctx, subject: invitation.identity, ...grant! };
    await expect(repo().list(scoped)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      repo().invite(scoped, {
        email: 'blocked-' + randomUUID() + '@example.test',
        role: 'admin',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // Scoped admins cannot replace the last organization-wide administrator.
    await expect(
      repo().change(f.ctx, f.identity.id, {
        kind: 'status',
        status: 'disabled',
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
    await repo().change(f.ctx, user.id, { kind: 'status', status: 'disabled' });
    expect(
      await memberships.resolveEventGrant!(
        invitation.identity,
        f.ctx.organizationId,
      ),
    ).toBeNull();
    expect([
      ...(await memberships.resolvePermissions(
        invitation.identity,
        f.ctx.organizationId,
      )),
    ]).toEqual([]);
  });
  it('keeps old invitation defaults organization-wide and empty event selections fail closed', async () => {
    const f = await seed();
    const whole = await invite(f);
    await redeem(f, whole);
    const memberships = createMembershipRepository(fixtures.connection.db);
    expect(
      await memberships.resolveEventGrant!(
        whole.identity,
        f.ctx.organizationId,
      ),
    ).toBeNull();
    expect(
      (
        await memberships.resolvePermissions(
          whole.identity,
          f.ctx.organizationId,
        )
      ).has('organization:update'),
    ).toBe(true);
    const scoped = await invite(f, [f.events[0]!.id]);
    await redeem(f, scoped);
    const pending = await invite(f, [f.events[0]!.id]);
    await fixtures.connection.db
      .delete(events)
      .where(eq(events.id, f.events[0]!.id));
    const grant = await memberships.resolveEventGrant!(
      scoped.identity,
      f.ctx.organizationId,
    );
    expect(grant?.eventIds).toEqual([]);
    expect([...grant!.permissions]).toEqual([]);
    await expect(redeem(f, pending)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(
      (
        await fixtures.connection.db
          .select()
          .from(teamInvitations)
          .where(eq(teamInvitations.id, pending.id))
      )[0]?.scopeKind,
    ).toBe('event');
  });
  it('keeps existing archived grants readable and rejects new assignments cleanly', async () => {
    const f = await seed();
    const existing = await invite(f, [f.events[0]!.id]);
    await redeem(f, existing);
    const pending = await invite(f, [f.events[0]!.id]);
    await fixtures.connection.db
      .update(events)
      .set({ status: 'archived' })
      .where(eq(events.id, f.events[0]!.id));
    expect(
      (
        await createMembershipRepository(fixtures.connection.db)
          .resolveEventGrant!(existing.identity, f.ctx.organizationId)
      )?.eventIds,
    ).toEqual([f.events[0]!.id]);
    await expect(invite(f, [f.events[0]!.id])).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(redeem(f, pending)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
  it('enforces tenant RLS for both scope tables under a non-owner role', async () => {
    const a = await seed(),
      b = await seed();
    const ai = await invite(a, [a.events[0]!.id]);
    await redeem(a, ai);
    const bi = await invite(b, [b.events[0]!.id]);
    await redeem(b, bi);
    const client = await fixtures.connection.pool.connect();
    const role = 'scope_' + randomUUID().replaceAll('-', '');
    try {
      await client.query('begin');
      await client.query('create role ' + role);
      await client.query('grant usage on schema public to ' + role);
      await client.query(
        'grant select,insert on membership_event_scope,team_invitation_event to ' +
          role,
      );
      await client.query('set local role ' + role);
      for (const org of [a.org, b.org]) {
        await client.query("select set_config('app.organization_id',$1,true)", [
          org,
        ]);
        for (const table of [
          'membership_event_scope',
          'team_invitation_event',
        ]) {
          const rows = await client.query(
            'select organization_id from ' + table,
          );
          expect(rows.rows).toEqual([{ organization_id: org }]);
        }
      }
      await client.query("select set_config('app.organization_id',$1,true)", [
        a.org,
      ]);
      await client.query('savepoint scope_write');
      await expect(
        client.query('insert into membership_event_scope values ($1,$2,$3)', [
          b.org,
          b.identity.id,
          b.events[1]!.id,
        ]),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('rollback to savepoint scope_write');
      await expect(
        client.query('insert into team_invitation_event values ($1,$2,$3)', [
          b.org,
          bi.id,
          b.events[1]!.id,
        ]),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
