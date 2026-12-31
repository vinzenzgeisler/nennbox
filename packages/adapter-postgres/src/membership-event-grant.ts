import { and, eq, sql } from 'drizzle-orm';
import {
  permissionsForRole,
  isMembershipRole,
  type ExternalIdentity,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';
import { membershipEventScopes } from './team-event-schema.js';

export async function resolveEventGrant(
  db: Pick<Database, 'transaction'>,
  identity: Pick<ExternalIdentity, 'issuer' | 'subject'>,
  organizationId: string,
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.organization_id', ${organizationId}, true)`,
    );
    const [member] = await tx
      .select({
        role: organizationMemberships.role,
        scopeKind: organizationMemberships.scopeKind,
        identityId: userIdentities.id,
      })
      .from(organizationMemberships)
      .innerJoin(
        userIdentities,
        eq(userIdentities.id, organizationMemberships.userIdentityId),
      )
      .where(
        and(
          eq(organizationMemberships.organizationId, organizationId),
          eq(userIdentities.issuer, identity.issuer),
          eq(userIdentities.subject, identity.subject),
          eq(organizationMemberships.status, 'active'),
        ),
      );
    if (!member || member.scopeKind === 'organization') return null;
    // Reserved class grants, or event grants without explicit assignments, grant nothing.
    const rows =
      member.scopeKind === 'event'
        ? await tx
            .select({ eventId: membershipEventScopes.eventId })
            .from(membershipEventScopes)
            .where(
              and(
                eq(membershipEventScopes.organizationId, organizationId),
                eq(membershipEventScopes.userIdentityId, member.identityId),
              ),
            )
        : [];
    const eventIds = rows.map((row) => row.eventId);
    const permissions =
      eventIds.length && isMembershipRole(member.role)
        ? new Set(permissionsForRole(member.role))
        : new Set<string>();
    for (const permission of permissions)
      if (permission.startsWith('organization:'))
        permissions.delete(permission);
    return { permissions, eventIds };
  });
}
