import { redeemTeamInvitation } from './team-redeem.js';
import {
  validateInvitationEvents,
  listTeamScopes,
} from './team-event-scope.js';
import { teamInvitationEvents } from './team-event-schema.js';
import { normalizeTeamEmail, ProviderError } from '@nennbox/core';
import { lookupTeamInvitation } from './team-invitation-info.js';
import { sendTeamInvitation } from './team-invitation-mail.js';
import { deriveTeamInvitationToken } from './team-token.js';
import {
  teamGuards,
  teamFailure as fail,
  teamHistoryRows,
} from './team-support.js';
import { randomBytes, createHash } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  defaultInvitationLifetime,
  isMembershipRole,
  type TeamRepository,
  type InvitationLifetime,
  type CanonicalOrigin,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';
import { teamInvitations } from './team-schema.js';
import { revokeBuiltinStaffSessionsForIdentity } from './staff-auth-locks.js';

const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export function createTeamRepository(
  db: Database,
  options: {
    canonicalOrigin?: CanonicalOrigin;
    lifetime?: InvitationLifetime;
    tokenKey?: string;
  } = {},
): TeamRepository {
  const lifetime = options.lifetime ?? defaultInvitationLifetime;
  if (
    ![
      lifetime.minimumSeconds,
      lifetime.defaultSeconds,
      lifetime.maximumSeconds,
    ].every(Number.isSafeInteger) ||
    lifetime.minimumSeconds < 1 ||
    lifetime.defaultSeconds < lifetime.minimumSeconds ||
    lifetime.maximumSeconds < lifetime.defaultSeconds
  )
    throw new Error('Invalid invitation lifetime');
  const { audit, admin, scope, pending } = teamGuards();
  return {
    lookup: (ctx, token) => lookupTeamInvitation(db, ctx, token),
    list: (ctx) =>
      db.transaction(async (tx) => {
        await admin(tx, ctx);
        const members = await tx
          .select({
            id: userIdentities.id,
            email: userIdentities.email,
            displayName: userIdentities.displayName,
            role: organizationMemberships.role,
            scopeKind: organizationMemberships.scopeKind,
            status: organizationMemberships.status,
            updatedAt: organizationMemberships.updatedAt,
            lastSignedInAt: organizationMemberships.lastSignedInAt,
          })
          .from(organizationMemberships)
          .innerJoin(
            userIdentities,
            eq(userIdentities.id, organizationMemberships.userIdentityId),
          )
          .where(eq(organizationMemberships.organizationId, ctx.organizationId))
          // SQL has no implicit order: a stable key keeps two reads of the same state identical.
          .orderBy(asc(userIdentities.email), asc(userIdentities.id));
        const invitations = await tx
          .select({
            id: teamInvitations.id,
            email: teamInvitations.email,
            role: teamInvitations.role,
            scopeKind: teamInvitations.scopeKind,
            expiresAt: teamInvitations.expiresAt,
            revokedAt: teamInvitations.revokedAt,
            redeemedAt: teamInvitations.redeemedAt,
          })
          .from(teamInvitations)
          .where(eq(teamInvitations.organizationId, ctx.organizationId))
          .orderBy(asc(teamInvitations.email), asc(teamInvitations.id));
        const history = await teamHistoryRows(tx, ctx.organizationId);
        const scopes = await listTeamScopes(tx, ctx);
        return {
          members: members.map((member) => ({
            ...member,
            events: scopes.members
              .filter((row) => row.identityId === member.id)
              .map(({ id, name }) => ({ id, name })),
          })),
          invitations: invitations.map((invitation) => ({
            ...invitation,
            events: scopes.invitations
              .filter((row) => row.invitationId === invitation.id)
              .map(({ id, name }) => ({ id, name })),
          })),
          history,
        };
      }),
    invite: (ctx, input) =>
      db.transaction(async (tx) => {
        await admin(tx, ctx);
        const seconds = input.lifetimeSeconds ?? lifetime.defaultSeconds;
        const email = normalizeTeamEmail(input.email);
        if (
          !isMembershipRole(input.role) ||
          !Number.isSafeInteger(seconds) ||
          seconds < lifetime.minimumSeconds ||
          seconds > lifetime.maximumSeconds
        )
          return fail('invalid_input');
        const eventIds = await validateInvitationEvents(
          tx,
          ctx,
          input.eventIds,
        );
        const nonce = randomBytes(32).toString('base64url');
        const token = deriveTeamInvitationToken(options.tokenKey, nonce);
        const [inviter] = await tx
          .select()
          .from(userIdentities)
          .where(
            and(
              eq(userIdentities.issuer, ctx.subject!.issuer),
              eq(userIdentities.subject, ctx.subject!.subject),
            ),
          );
        const [invitation] = await tx
          .insert(teamInvitations)
          .values({
            organizationId: ctx.organizationId,
            invitedByLabel:
              inviter?.displayName?.trim() || inviter?.email || null,
            email,
            role: input.role,
            scopeKind: input.eventIds === undefined ? 'organization' : 'event',
            tokenHash: digest(token),
            expiresAt: new Date(Date.now() + seconds * 1000),
          })
          .returning();
        if (eventIds.length)
          await tx.insert(teamInvitationEvents).values(
            eventIds.map((eventId) => ({
              organizationId: ctx.organizationId,
              invitationId: invitation!.id,
              eventId,
            })),
          );
        await sendTeamInvitation(db, tx, ctx, invitation!, nonce, options);
        await audit(tx, ctx, 'invited', invitation!.id, {
          email,
          role: input.role,
        });
        return invitation!.id;
      }),
    revoke: (ctx, id) =>
      db.transaction(async (tx) => {
        await admin(tx, ctx);
        await pending(tx, ctx, id);
        await tx
          .update(teamInvitations)
          .set({ revokedAt: new Date() })
          .where(scope(ctx, id));
        await audit(tx, ctx, 'invitation_revoked', id);
      }),
    resend: (ctx, id) =>
      db.transaction(async (tx) => {
        await admin(tx, ctx);
        const invitation = await pending(tx, ctx, id);
        const nonce = randomBytes(32).toString('base64url');
        const token = deriveTeamInvitationToken(options.tokenKey, nonce);
        await tx
          .update(teamInvitations)
          .set({ tokenHash: digest(token) })
          .where(scope(ctx, id));
        await sendTeamInvitation(db, tx, ctx, invitation, nonce, options);
        await audit(tx, ctx, 'invitation_resent', id);
      }),
    change: (ctx, id, change) =>
      db.transaction(async (tx) => {
        await admin(tx, ctx);
        const where = and(
          eq(organizationMemberships.organizationId, ctx.organizationId),
          eq(organizationMemberships.userIdentityId, id),
        );
        const [member] = await tx
          .select()
          .from(organizationMemberships)
          .where(where);
        if (!member) return fail('not_found');
        const next = {
          ...member,
          ...(change.kind === 'role'
            ? { role: change.role }
            : { status: change.status }),
        };
        if (
          !isMembershipRole(next.role) ||
          !['active', 'disabled'].includes(next.status)
        )
          return fail('invalid_input');
        if (
          member.role === 'admin' &&
          member.scopeKind === 'organization' &&
          member.status === 'active' &&
          (next.role !== 'admin' || next.status !== 'active')
        ) {
          const admins = await tx
            .select()
            .from(organizationMemberships)
            .where(
              and(
                eq(organizationMemberships.organizationId, ctx.organizationId),
                eq(organizationMemberships.role, 'admin'),
                eq(organizationMemberships.scopeKind, 'organization'),
                eq(organizationMemberships.status, 'active'),
              ),
            );
          if (admins.length <= 1)
            throw new ProviderError(
              'conflict',
              'Mindestens ein aktiver Administrator muss im Team bleiben.',
            );
        }
        const now = new Date();
        if (member.role !== next.role || member.status !== next.status)
          await revokeBuiltinStaffSessionsForIdentity(tx, id, now);
        await tx
          .update(organizationMemberships)
          .set({ role: next.role, status: next.status, updatedAt: now })
          .where(where);
        await audit(tx, ctx, 'membership_changed', id, {
          before: { role: member.role, status: member.status },
          after: { role: next.role, status: next.status },
        });
      }),
    redeem: (ctx, identity, token) =>
      redeemTeamInvitation(db, ctx, identity, token),
  };
}
