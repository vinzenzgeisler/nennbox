import type { ParticipantLocale } from '@nennbox/contracts';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import { lockEventShared } from './guards/event-write-guard.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import {
  maskEmail,
  mintParticipantMailLink,
  participantAccessTokenSchema,
  participantLinkVariables,
  revokeParticipantGroupAccess,
  type AccessWriteExecutor,
} from './participant-access-token.js';
import {
  confirmParticipantStepUp,
  confirmParticipantStepUpAnswer,
  requestParticipantStepUp,
} from './participant-step-up.js';
import { participantMailTokens } from './schema/participant-access.js';
import { driverPortalSessions } from './schema/driver-portal.js';
import { registrationGroups, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import type { Database } from './database.js';

export function createParticipantAccess(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
) {
  /**
   * Loads the resend target of a presented mail token. Revoked tokens stay
   * dead: an office revocation, "überall abmelden", an address change or a
   * full withdrawal must never be undone by a mailed resend. Expired tokens
   * may resend; that is the whole point of the one-click flow.
   */
  const resendTarget = async (
    ctx: RequestContext,
    token: string,
    reader = db,
  ) => {
    if (!participantAccessTokenSchema.test(token)) return null;
    const [row] = await reader
      .select({
        eventId: participantMailTokens.eventId,
        groupId: participantMailTokens.registrationGroupId,
        contactEmail: registrationGroups.contactEmail,
        firstName: people.firstName,
        eventName: events.name,
        eventStatus: events.status,
      })
      .from(participantMailTokens)
      .innerJoin(
        registrationGroups,
        and(
          eq(
            registrationGroups.organizationId,
            participantMailTokens.organizationId,
          ),
          eq(registrationGroups.eventId, participantMailTokens.eventId),
          eq(registrationGroups.id, participantMailTokens.registrationGroupId),
        ),
      )
      .innerJoin(
        people,
        and(
          eq(people.organizationId, registrationGroups.organizationId),
          eq(people.id, registrationGroups.personId),
        ),
      )
      .innerJoin(
        events,
        and(
          eq(events.organizationId, participantMailTokens.organizationId),
          eq(events.id, participantMailTokens.eventId),
        ),
      )
      .where(
        and(
          eq(participantMailTokens.organizationId, ctx.organizationId),
          eq(participantMailTokens.tokenHash, hashPersonalLinkToken(token)),
          isNull(participantMailTokens.revokedAt),
        ),
      )
      .limit(1);
    return row?.contactEmail && row.eventStatus !== 'archived' ? row : null;
  };
  /** Loads the live session the presented token belongs to, whatever its source. */
  const sessionRow = async (ctx: RequestContext, token: string) => {
    if (!participantAccessTokenSchema.test(token)) return null;
    const [row] = await db
      .select({
        id: driverPortalSessions.id,
        eventId: driverPortalSessions.eventId,
        groupId: driverPortalSessions.registrationGroupId,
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
  return {
    revokeGroupAccess: (
      tx: AccessWriteExecutor,
      ctx: RequestContext,
      args: Parameters<typeof revokeParticipantGroupAccess>[2],
    ) => revokeParticipantGroupAccess(tx, ctx.organizationId, args),
    /** "Überall abmelden": the presented session names the group; every credential of it dies. */
    async logoutAll(ctx: RequestContext, token: string) {
      const session = await sessionRow(ctx, token);
      if (!session) return false;
      await db.transaction(async (tx) => {
        await revokeParticipantGroupAccess(tx, ctx.organizationId, {
          eventId: session.eventId,
          registrationGroupId: session.groupId,
          sessionId: session.id,
          action: 'logout-all',
        });
      });
      return true;
    },
    /**
     * The masked contact address of a presented, still resendable mail token.
     * Powers the "Neuen Link an t***@beispiel.de senden" button of an expired
     * link. Only the holder of the unguessable token ever sees it, so this
     * reveals nothing the mailbox owner did not already have.
     */
    async mailLinkResendInfo(ctx: RequestContext, token: string) {
      const row = await resendTarget(ctx, token);
      return row?.contactEmail
        ? { maskedEmail: maskEmail(row.contactEmail) }
        : null;
    },
    /**
     * One-click resend for an expired link. The presented token only names the
     * registration group; the fresh link always goes to the group's current
     * contact address, so a forwarded or leaked old link hands nothing to its
     * holder. The route answers uniformly, whatever the token's state.
     */
    async resendLink(
      ctx: RequestContext,
      token: string,
      locale: ParticipantLocale,
    ) {
      if (!(await resolveCanonicalOrigin(canonicalOrigin, ctx))) return null;
      const row = await resendTarget(ctx, token);
      if (!row?.contactEmail) return null;
      // Archived events never mint a fresh link: uniform answer, no write.
      if (row.eventStatus === 'archived')
        return { maskedEmail: maskEmail(row.contactEmail) };
      const mailed = await db.transaction(async (tx) => {
        if (
          (await lockEventShared(tx, ctx.organizationId, row.eventId)) !==
          'writable'
        )
          return false;
        await tx
          .select({ id: registrationGroups.id })
          .from(registrationGroups)
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, row.groupId),
            ),
          )
          .for('no key update');
        // Re-authorize the presented token under event → group locks.
        if (!(await resendTarget(ctx, token, tx as unknown as Database)))
          return false;
        // One fresh link per minute and group, whatever the presented token's
        // state: a spammed resend never floods the mailbox.
        const [recent] = await tx
          .select({ id: participantMailTokens.id })
          .from(participantMailTokens)
          .where(
            and(
              eq(participantMailTokens.organizationId, ctx.organizationId),
              eq(participantMailTokens.registrationGroupId, row.groupId),
              // A revoked link (sign-out everywhere, office revocation) does not
              // count: its owner has no working link and must get a new one.
              isNull(participantMailTokens.revokedAt),
              sql`${participantMailTokens.createdAt} > now() - interval '1 minute'`,
            ),
          )
          .limit(1);
        if (recent) return true;
        const minted = await mintParticipantMailLink(tx, {
          organizationId: ctx.organizationId,
          eventId: row.eventId,
          registrationGroupId: row.groupId,
          recipient: row.contactEmail,
        });
        if (!minted?.tokenId) return false;
        await enqueueMailOutbox(
          db,
          ctx.organizationId,
          {
            eventId: row.eventId,
            registrationGroupId: row.groupId,
            templateKey: 'driver-portal-link',
            templateVersion: 1,
            locale,
            recipient: row.contactEmail!,
            idempotencyKey: `driver-portal-resend:${minted.tokenId}`,
            variables: {
              recipientName: row.firstName,
              eventName: row.eventName,
              ...participantLinkVariables(minted, 'linkUrl', minted.path),
            },
          },
          tx,
        );
        return true;
      });
      return mailed ? { maskedEmail: maskEmail(row.contactEmail) } : null;
    },
    requestStepUp: (
      ctx: RequestContext,
      token: string,
      locale: ParticipantLocale,
    ) => requestParticipantStepUp(db, ctx, token, locale),
    confirmStepUp: (ctx: RequestContext, token: string, code: string) =>
      confirmParticipantStepUp(db, ctx, token, code),
    confirmStepUpAnswer: (ctx: RequestContext, token: string, answer: string) =>
      confirmParticipantStepUpAnswer(db, ctx, token, answer),
  };
}
export type ParticipantAccess = ReturnType<typeof createParticipantAccess>;
