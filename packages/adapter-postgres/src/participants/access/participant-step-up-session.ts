import { and, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import { participantAccessTokenSchema } from './participant-access-token.js';
import { driverPortalSessions } from '../../schema/driver-portal.js';
import type { Database } from '../../database.js';

type StepUpSession = {
  id: string;
  eventId: string;
  groupId: string;
  healthErasureOnly: boolean;
};

/** Loads the live session the presented token names; erasure-only sessions never step up. */
export const stepUpSession = async (
  db: Database,
  ctx: RequestContext,
  token: string,
): Promise<StepUpSession | null> => {
  if (!participantAccessTokenSchema.test(token)) return null;
  const [row] = await db
    .select({
      id: driverPortalSessions.id,
      eventId: driverPortalSessions.eventId,
      groupId: driverPortalSessions.registrationGroupId,
      healthErasureOnly: driverPortalSessions.healthErasureOnly,
    })
    .from(driverPortalSessions)
    .where(
      and(
        eq(driverPortalSessions.organizationId, ctx.organizationId),
        eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
        isNull(driverPortalSessions.revokedAt),
        sql`${driverPortalSessions.expiresAt} > now()`,
      ),
    )
    .limit(1);
  return row ?? null;
};
