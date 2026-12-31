import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  isMembershipRole,
  type RequestContext,
  type TeamInvitationInfo,
} from '@nennbox/core';
import type { Database } from './database.js';
import { loadMailBranding } from './mail-branding.js';
import { invitationEventNames } from './team-event-scope.js';
import { teamInvitations } from './team-schema.js';

/** Bearer token grants only this minimal presentation, never membership or internal records. */
export async function lookupTeamInvitation(
  db: Database,
  ctx: RequestContext,
  token: string,
): Promise<TeamInvitationInfo | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await db
    .select()
    .from(teamInvitations)
    .where(
      and(
        eq(teamInvitations.organizationId, ctx.organizationId),
        eq(
          teamInvitations.tokenHash,
          createHash('sha256').update(token).digest('hex'),
        ),
      ),
    );
  if (
    !row ||
    row.revokedAt ||
    row.redeemedAt ||
    row.expiresAt <= new Date() ||
    !isMembershipRole(row.role)
  )
    return null;
  const branding = await loadMailBranding(db, ctx.organizationId, null);
  return {
    organizationName: branding.name ?? 'NENNBOX',
    role: row.role,
    invitedBy: row.invitedByLabel,
    logoObjectId: branding.logoObjectId ?? null,
    eventNames: await invitationEventNames(db, ctx.organizationId, row.id),
  };
}
