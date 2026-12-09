import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import { hashPersonalLinkToken } from './personal-link-token.js';
import {
  auditParticipantAccess,
  PARTICIPANT_STEP_UP_CODE_TTL,
  PARTICIPANT_STEP_UP_MAX_ATTEMPTS,
  PARTICIPANT_STEP_UP_WINDOW,
  participantAccessTokenSchema,
} from './participant-access-token.js';
import { participantStepUpCodes } from './schema/participant-access.js';
import { driverPortalSessions } from './schema/driver-portal.js';
import { registrationGroups, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import type { Database } from './database.js';

type StepUpSession = {
  id: string;
  eventId: string;
  groupId: string;
  healthErasureOnly: boolean;
};

/** Loads the live session the presented token names; erasure-only sessions never step up. */
const stepUpSession = async (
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

/**
 * Mails a fresh 6-digit code to the group's contact address. The session
 * names the group; the code never travels in a URL. Erasure-only sessions
 * (after a full withdrawal) get nothing: their remaining right is erasure
 * and must stay reachable without a step-up (#291).
 */
export async function requestParticipantStepUp(
  db: Database,
  ctx: RequestContext,
  token: string,
  locale: 'de' | 'en',
) {
  const session = await stepUpSession(db, ctx, token);
  if (!session || session.healthErasureOnly) return false;
  const [target] = await db
    .select({
      contactEmail: registrationGroups.contactEmail,
      firstName: people.firstName,
      eventName: events.name,
    })
    .from(registrationGroups)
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
        eq(events.organizationId, registrationGroups.organizationId),
        eq(events.id, registrationGroups.eventId),
      ),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, ctx.organizationId),
        eq(registrationGroups.id, session.groupId),
      ),
    )
    .limit(1);
  if (!target?.contactEmail) return false;
  const code = String(
    crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000,
  ).padStart(6, '0');
  return db.transaction(async (tx) => {
    const now = new Date();
    await tx
      .update(participantStepUpCodes)
      .set({ consumedAt: now })
      .where(
        and(
          eq(participantStepUpCodes.organizationId, ctx.organizationId),
          eq(participantStepUpCodes.sessionId, session.id),
          isNull(participantStepUpCodes.consumedAt),
        ),
      );
    const [created] = await tx
      .insert(participantStepUpCodes)
      .values({
        organizationId: ctx.organizationId,
        sessionId: session.id,
        codeHash: hashPersonalLinkToken(code),
        expiresAt: new Date(now.getTime() + PARTICIPANT_STEP_UP_CODE_TTL),
      })
      .returning({ id: participantStepUpCodes.id });
    await auditParticipantAccess(tx, {
      organizationId: ctx.organizationId,
      eventId: session.eventId,
      registrationGroupId: session.groupId,
      sessionId: session.id,
      action: 'step-up-request',
    });
    // The code row id keys the outbox entry: re-enqueueing the same logical
    // mail dedupes, while every fresh code is a fresh mail.
    await enqueueMailOutbox(
      db,
      ctx.organizationId,
      {
        eventId: session.eventId,
        registrationGroupId: session.groupId,
        templateKey: 'driver-portal-stepup',
        templateVersion: 1,
        locale,
        recipient: target.contactEmail!,
        idempotencyKey: `driver-portal-stepup:${created!.id}`,
        variables: {
          recipientName: target.firstName,
          eventName: target.eventName,
          code,
        },
      },
      tx,
    );
    return true;
  });
}

/** Confirms a step-up code and opens the 15-minute window for sensitive actions. */
export async function confirmParticipantStepUp(
  db: Database,
  ctx: RequestContext,
  token: string,
  code: string,
) {
  const session = await stepUpSession(db, ctx, token);
  if (!session || session.healthErasureOnly) return false;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(participantStepUpCodes)
      .where(
        and(
          eq(participantStepUpCodes.organizationId, ctx.organizationId),
          eq(participantStepUpCodes.sessionId, session.id),
          isNull(participantStepUpCodes.consumedAt),
          sql`${participantStepUpCodes.expiresAt} > now()`,
        ),
      )
      .orderBy(desc(participantStepUpCodes.createdAt))
      .limit(1);
    if (!row || row.attempts >= PARTICIPANT_STEP_UP_MAX_ATTEMPTS) return false;
    const now = new Date();
    if (row.codeHash !== hashPersonalLinkToken(code)) {
      await tx
        .update(participantStepUpCodes)
        .set({ attempts: row.attempts + 1 })
        .where(
          and(
            eq(participantStepUpCodes.id, row.id),
            eq(participantStepUpCodes.organizationId, ctx.organizationId),
          ),
        );
      return false;
    }
    await tx
      .update(participantStepUpCodes)
      .set({ consumedAt: now })
      .where(
        and(
          eq(participantStepUpCodes.id, row.id),
          eq(participantStepUpCodes.organizationId, ctx.organizationId),
        ),
      );
    await tx
      .update(driverPortalSessions)
      .set({
        stepUpExpiresAt: new Date(now.getTime() + PARTICIPANT_STEP_UP_WINDOW),
      })
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.id, session.id),
        ),
      );
    await auditParticipantAccess(tx, {
      organizationId: ctx.organizationId,
      eventId: session.eventId,
      registrationGroupId: session.groupId,
      sessionId: session.id,
      action: 'step-up-confirm',
    });
    return true;
  });
}
