import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  normalizeTeamEmail,
  type ExternalIdentity,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  organizationMemberships,
  userIdentities,
  events,
} from './schema/organization.js';
import { teamInvitations } from './team-schema.js';
import {
  membershipEventScopes,
  teamInvitationEvents,
} from './team-event-schema.js';
import { teamFailure as fail, teamGuards } from './team-support.js';
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export function redeemTeamInvitation(
  db: Database,
  ctx: RequestContext,
  identity: ExternalIdentity,
  token: string,
) {
  const { lock, scope, audit } = teamGuards();
  return db.transaction(async (tx) => {
    await lock(tx, ctx);
    if (
      !ctx.subject ||
      ctx.subject.issuer !== identity.issuer ||
      ctx.subject.subject !== identity.subject ||
      !identity.emailVerified ||
      !identity.email ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    )
      return fail('forbidden');
    const email = normalizeTeamEmail(identity.email);
    const [invitation] = await tx
      .select()
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.organizationId, ctx.organizationId),
          eq(teamInvitations.tokenHash, digest(token)),
        ),
      );
    if (
      !invitation ||
      invitation.email !== email ||
      invitation.revokedAt ||
      invitation.redeemedAt ||
      invitation.expiresAt <= new Date()
    )
      return fail('forbidden');
    const [user] = await tx
      .insert(userIdentities)
      .values({
        issuer: identity.issuer,
        subject: identity.subject,
        email,
        emailVerified: true,
        displayName: identity.displayName,
      })
      .onConflictDoUpdate({
        target: [userIdentities.issuer, userIdentities.subject],
        set: {
          email,
          emailVerified: true,
          updatedAt: new Date(),
        },
      })
      .returning();
    // An invite cannot silently reactivate or change an existing membership.
    const [existing] = await tx
      .select()
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.organizationId),
          eq(organizationMemberships.userIdentityId, user!.id),
        ),
      );
    if (existing) return fail('conflict');
    const assigned = await tx
      .select({ eventId: teamInvitationEvents.eventId, status: events.status })
      .from(teamInvitationEvents)
      .innerJoin(
        events,
        and(
          eq(events.organizationId, teamInvitationEvents.organizationId),
          eq(events.id, teamInvitationEvents.eventId),
        ),
      )
      .where(
        and(
          eq(teamInvitationEvents.organizationId, ctx.organizationId),
          eq(teamInvitationEvents.invitationId, invitation.id),
        ),
      );
    if (
      invitation.scopeKind === 'event' &&
      (!assigned.length || assigned.some((row) => row.status === 'archived'))
    )
      return fail('forbidden');
    await tx.insert(organizationMemberships).values({
      organizationId: ctx.organizationId,
      userIdentityId: user!.id,
      role: invitation.role,
      scopeKind: invitation.scopeKind,
      scopeId: invitation.scopeKind === 'event' ? assigned[0]!.eventId : null,
      status: 'active',
    });
    if (invitation.scopeKind === 'event')
      await tx.insert(membershipEventScopes).values(
        assigned.map(({ eventId }) => ({
          organizationId: ctx.organizationId,
          userIdentityId: user!.id,
          eventId,
        })),
      );
    await tx
      .update(teamInvitations)
      .set({ redeemedAt: new Date() })
      .where(scope(ctx, invitation.id));
    await audit(tx, ctx, 'invitation_redeemed', invitation.id, {
      identityId: user!.id,
      role: invitation.role,
    });
  });
}
