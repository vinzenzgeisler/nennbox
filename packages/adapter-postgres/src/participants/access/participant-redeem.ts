import { and, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import { entryStatusCategory } from '../../entry-status-category.js';
import { createPersonalLinkToken } from '../../personal-link-token.js';
import {
  auditParticipantAccess,
  PARTICIPANT_SESSION_TTL,
  PARTICIPANT_STEP_UP_WINDOW,
} from './participant-access-token.js';
import { participantMailTokens } from '../../schema/participant-access.js';
import { driverPortalSessions } from '../../schema/driver-portal.js';
import { lockEventShared } from '../../guards/event-write-guard.js';
import type { Database } from '../../database.js';

/** The fresh-link step-up: a link no older than 15 minutes vouches for the mailbox. */
export const stepUpFromLink = (linkCreatedAt: Date) => {
  const until = linkCreatedAt.getTime() + PARTICIPANT_STEP_UP_WINDOW;
  return until > Date.now() ? new Date(until) : null;
};

export const hasActiveEntry = async (
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  organizationId: string,
  eventId: string,
  groupId: string,
) => {
  const active = await tx.execute(
    sql`select 1 from entry e join entry_workflow_revision r on r.organization_id=e.organization_id and r.id=e.workflow_revision_id where e.organization_id=${organizationId} and e.event_id=${eventId} and e.registration_group_id=${groupId} and e.deleted_at is null and ${entryStatusCategory(sql`e.organization_id`, sql`e.workflow_revision_id`, sql`e.acceptance_status`)} <> 'withdrawn' limit 1`,
  );
  return (active as unknown as { rows: unknown[] }).rows.length > 0;
};

/**
 * Exchanges a personal mail token for a fresh 30-day sliding device session
 * inside the caller's transaction (#291). Multi-use: the token stays valid
 * for its whole lifetime, so every redeem of the same mailed link works.
 * Archived events and groups without an active entry refuse silently.
 */
export async function redeemMailToken(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  ctx: RequestContext,
  tokenHash: string,
): Promise<{ token: string; maxAgeSeconds: number } | null> {
  const [mail] = await tx
    .select({
      eventId: participantMailTokens.eventId,
      groupId: participantMailTokens.registrationGroupId,
      createdAt: participantMailTokens.createdAt,
    })
    .from(participantMailTokens)
    .where(
      and(
        eq(participantMailTokens.organizationId, ctx.organizationId),
        eq(participantMailTokens.tokenHash, tokenHash),
        isNull(participantMailTokens.revokedAt),
        sql`${participantMailTokens.expiresAt} > now()`,
      ),
    )
    .limit(1);
  if (!mail) return null;
  if (
    (await lockEventShared(tx, ctx.organizationId, mail.eventId)) !== 'writable'
  )
    return null;
  if (
    !(await hasActiveEntry(tx, ctx.organizationId, mail.eventId, mail.groupId))
  )
    return null;
  // The initial lookup is only a hint: email confirmation may revoke the link
  // while redemption waits for its event lock. Reauthorize under that lock.
  const [valid] = await tx
    .select({ id: participantMailTokens.id })
    .from(participantMailTokens)
    .where(
      and(
        eq(participantMailTokens.organizationId, ctx.organizationId),
        eq(participantMailTokens.tokenHash, tokenHash),
        isNull(participantMailTokens.revokedAt),
        sql`${participantMailTokens.expiresAt} > clock_timestamp()`,
      ),
    )
    .limit(1);
  if (!valid) return null;
  const sessionToken = createPersonalLinkToken(PARTICIPANT_SESSION_TTL);
  const [created] = await tx
    .insert(driverPortalSessions)
    .values({
      organizationId: ctx.organizationId,
      eventId: mail.eventId,
      registrationGroupId: mail.groupId,
      tokenHash: sessionToken.tokenHash,
      expiresAt: sessionToken.expiresAt,
      source: 'mail-link',
      stepUpExpiresAt: stepUpFromLink(mail.createdAt),
    })
    .returning({ id: driverPortalSessions.id });
  await auditParticipantAccess(tx, {
    organizationId: ctx.organizationId,
    eventId: mail.eventId,
    registrationGroupId: mail.groupId,
    sessionId: created!.id,
    action: 'redeem',
  });
  return {
    token: sessionToken.token,
    maxAgeSeconds: PARTICIPANT_SESSION_TTL / 1000,
  };
}
