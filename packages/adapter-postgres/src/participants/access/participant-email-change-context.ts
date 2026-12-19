import { and, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { TransactionDatabase } from '../../database.js';
import { driverPortalSessions } from '../../schema/driver-portal.js';
import { events } from '../../schema/organization.js';
import { registrationGroups, people } from '../../schema/entries.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import { participantAccessTokenSchema } from './participant-access-token.js';

/** Lock order: event first, group, session. Re-read authorization under locks. */
export async function emailChangeContext(
  tx: TransactionDatabase,
  ctx: RequestContext,
  token: string,
) {
  if (!participantAccessTokenSchema.test(token)) return null;
  const predicate = and(
    eq(driverPortalSessions.organizationId, ctx.organizationId),
    eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
    isNull(driverPortalSessions.revokedAt),
    eq(driverPortalSessions.healthErasureOnly, false),
    sql`${driverPortalSessions.expiresAt} > clock_timestamp()`,
  );
  const [hint] = await tx
    .select()
    .from(driverPortalSessions)
    .where(predicate)
    .limit(1);
  if (!hint) return null;
  // Serialize email changes across groups in the same event, including collision checks.
  const [event] = await tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.organizationId, ctx.organizationId),
        eq(events.id, hint.eventId),
      ),
    )
    .for('update');
  if (!event || event.status === 'archived') return null;
  const [group] = await tx
    .select()
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, ctx.organizationId),
        eq(registrationGroups.eventId, hint.eventId),
        eq(registrationGroups.id, hint.registrationGroupId),
      ),
    )
    .for('update');
  const [session] = await tx
    .select({
      id: driverPortalSessions.id,
      fresh: sql<boolean>`${driverPortalSessions.stepUpExpiresAt} > clock_timestamp()`,
    })
    .from(driverPortalSessions)
    .where(predicate)
    .for('update');
  if (!group || !session) return null;
  if (!session.fresh) return 'step_up_required' as const;
  const [person] = await tx
    .select()
    .from(people)
    .where(
      and(
        eq(people.organizationId, ctx.organizationId),
        eq(people.id, group.personId),
      ),
    );
  return {
    group,
    session,
    event,
    email: group.contactEmail ?? person?.email,
    name: person?.firstName ?? '',
  };
}

/** Identity is group-scoped: never use a stale global person address over an override. */
export async function emailAlreadyUsed(
  tx: TransactionDatabase,
  org: string,
  event: string,
  group: string,
  email: string,
) {
  const result = await tx.execute(
    sql`select 1 from registration_group g join person p on p.organization_id=g.organization_id and p.id=g.person_id where g.organization_id=${org} and g.event_id=${event} and g.id<>${group} and lower(trim(coalesce(g.contact_email,p.email)))=${email} limit 1`,
  );
  return result.rows.length > 0;
}
