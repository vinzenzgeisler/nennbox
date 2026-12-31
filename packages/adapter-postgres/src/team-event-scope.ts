import { and, asc, eq, inArray } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { uuidPattern } from './database.js';
import { events } from './schema/organization.js';
import {
  membershipEventScopes,
  teamInvitationEvents,
} from './team-event-schema.js';
import { teamFailure } from './team-support.js';

export async function validateInvitationEvents(
  tx: TransactionDatabase,
  ctx: RequestContext,
  ids?: string[],
) {
  if (ids === undefined) return [];
  if (
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => !uuidPattern.test(id)) ||
    new Set(ids).size !== ids.length
  )
    return teamFailure('invalid_input');
  const rows = await tx
    .select({ id: events.id, status: events.status })
    .from(events)
    .where(
      and(
        eq(events.organizationId, ctx.organizationId),
        inArray(events.id, ids),
      ),
    )
    .for('key share');
  if (rows.length !== ids.length) return teamFailure('not_found');
  if (rows.some((row) => row.status === 'archived'))
    return teamFailure('invalid_input');
  return ids;
}

export async function listTeamScopes(
  tx: TransactionDatabase,
  ctx: RequestContext,
) {
  const members = await tx
    .select({
      identityId: membershipEventScopes.userIdentityId,
      id: events.id,
      name: events.name,
    })
    .from(membershipEventScopes)
    .innerJoin(
      events,
      and(
        eq(events.organizationId, membershipEventScopes.organizationId),
        eq(events.id, membershipEventScopes.eventId),
      ),
    )
    .where(eq(membershipEventScopes.organizationId, ctx.organizationId))
    .orderBy(asc(events.startsOn), asc(events.name), asc(events.id));
  const invitations = await tx
    .select({
      invitationId: teamInvitationEvents.invitationId,
      id: events.id,
      name: events.name,
    })
    .from(teamInvitationEvents)
    .innerJoin(
      events,
      and(
        eq(events.organizationId, teamInvitationEvents.organizationId),
        eq(events.id, teamInvitationEvents.eventId),
      ),
    )
    .where(eq(teamInvitationEvents.organizationId, ctx.organizationId))
    .orderBy(asc(events.startsOn), asc(events.name), asc(events.id));
  return { members, invitations };
}

/** Display names of the events an invitation is limited to, in a stable order. */
export async function invitationEventNames(
  tx: Pick<TransactionDatabase, 'select'>,
  organizationId: string,
  invitationId: string,
): Promise<string[]> {
  const rows = await tx
    .select({ name: events.name })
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
        eq(teamInvitationEvents.organizationId, organizationId),
        eq(teamInvitationEvents.invitationId, invitationId),
      ),
    )
    .orderBy(asc(events.startsOn), asc(events.name));
  return rows.map((row) => row.name);
}
