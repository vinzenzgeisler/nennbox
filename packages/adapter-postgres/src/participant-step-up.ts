import type { ParticipantLocale } from '@nennbox/contracts';
import { stepUpSession } from './participant-step-up-session.js';
import { allowGroupStepUpRequest } from './participant-step-up-requests.js';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import {
  auditParticipantAccess,
  PARTICIPANT_STEP_UP_CODE_TTL,
  PARTICIPANT_STEP_UP_MAX_ATTEMPTS,
  PARTICIPANT_STEP_UP_MAX_REQUESTS,
  PARTICIPANT_STEP_UP_REQUEST_WINDOW,
  PARTICIPANT_STEP_UP_WINDOW,
} from './participant-access-token.js';
import {
  deriveParticipantStepUpCode,
  hashParticipantStepUpCode,
  newParticipantAccessNonce,
  participantAccessKey,
} from './participant-access-key.js';
import { confirmParticipantChallenge } from './participant-step-up-challenge.js';
import { participantStepUpCodes } from './schema/participant-access.js';
import {
  driverPortalAuditEvents,
  driverPortalSessions,
} from './schema/driver-portal.js';
import { registrationGroups, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import { lockEventShared } from './guards/event-write-guard.js';
import type { Database } from './database.js';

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
  locale: ParticipantLocale,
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
  // Keyed derivation, as for personal links: the outbox keeps a public nonce,
  // the worker derives the six digits at send time, the database keeps only a
  // keyed hash (#291, review P1-2).
  const key = participantAccessKey();
  if (!key) return false;
  const nonce = newParticipantAccessNonce();
  const code = deriveParticipantStepUpCode(key, nonce);
  return db.transaction(async (tx) => {
    // Existing sessions may verify the mailbox for archive health erasure.
    // This does not create a session or reopen archived business mutations.
    if (
      (await lockEventShared(tx, ctx.organizationId, session.eventId)) ===
      'missing'
    )
      return false;
    // Lock order: event → group → session, matching challenge/revocation.
    if (
      !(await allowGroupStepUpRequest(tx, ctx.organizationId, session.groupId))
    )
      return false;
    // Serialize requests per session, then cap them: every code is a fresh
    // mail to the owner and a fresh set of guesses, so a holder of a forwarded
    // link must not be able to mint codes without limit (#291, review P1-1).
    await tx
      .select({ id: driverPortalSessions.id })
      .from(driverPortalSessions)
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.id, session.id),
        ),
      )
      .for('update');
    const [recent] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(driverPortalAuditEvents)
      .where(
        and(
          eq(driverPortalAuditEvents.organizationId, ctx.organizationId),
          eq(driverPortalAuditEvents.sessionId, session.id),
          eq(driverPortalAuditEvents.action, 'step-up-request'),
          sql`${driverPortalAuditEvents.occurredAt} > now() - ${`${PARTICIPANT_STEP_UP_REQUEST_WINDOW / 60_000} minutes`}::interval`,
        ),
      );
    if ((recent?.n ?? 0) >= PARTICIPANT_STEP_UP_MAX_REQUESTS) return false;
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
        codeHash: hashParticipantStepUpCode(key, session.id, code),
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
          accessNonce: nonce,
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
  const key = participantAccessKey();
  if (!session || session.healthErasureOnly || !key) return false;
  return db.transaction(async (tx) => {
    const eventState = await lockEventShared(
      tx,
      ctx.organizationId,
      session.eventId,
    );
    if (eventState === 'missing') return false;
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
    if (!row) return false;
    const now = new Date();
    // Count the attempt first and atomically: parallel guesses each take their
    // own increment, and the sixth one finds no row to try against, so the
    // limit holds under concurrency (#291, review P1-1).
    const [attempt] = await tx
      .update(participantStepUpCodes)
      .set({ attempts: sql`${participantStepUpCodes.attempts} + 1` })
      .where(
        and(
          eq(participantStepUpCodes.id, row.id),
          eq(participantStepUpCodes.organizationId, ctx.organizationId),
          isNull(participantStepUpCodes.consumedAt),
          sql`${participantStepUpCodes.attempts} < ${PARTICIPANT_STEP_UP_MAX_ATTEMPTS}`,
        ),
      )
      .returning({ codeHash: participantStepUpCodes.codeHash });
    if (!attempt) return false;
    if (attempt.codeHash !== hashParticipantStepUpCode(key, session.id, code)) {
      // Internal security trail only: never store the guess or expected code.
      await auditParticipantAccess(tx, {
        organizationId: ctx.organizationId,
        eventId: session.eventId,
        registrationGroupId: session.groupId,
        sessionId: session.id,
        action: 'step-up-fail',
      });
      return false;
    }
    // Single use, also against two parallel correct confirmations.
    const [consumed] = await tx
      .update(participantStepUpCodes)
      .set({ consumedAt: now })
      .where(
        and(
          eq(participantStepUpCodes.id, row.id),
          eq(participantStepUpCodes.organizationId, ctx.organizationId),
          isNull(participantStepUpCodes.consumedAt),
        ),
      )
      .returning({ id: participantStepUpCodes.id });
    if (!consumed) return false;
    // On archives the confirmation audit is a deletion-only proof. Do not
    // update the session's general step-up window or its challenge counters.
    if (eventState === 'writable') {
      await tx
        .update(driverPortalSessions)
        .set({
          // Never shortens a longer window a correct security answer opened.
          stepUpExpiresAt: sql`greatest(coalesce(${driverPortalSessions.stepUpExpiresAt}, ${now.toISOString()}::timestamptz), ${new Date(now.getTime() + PARTICIPANT_STEP_UP_WINDOW).toISOString()}::timestamptz)`,
          // The mailbox proves the owner; a locked question opens again.
          challengeAttempts: 0,
        })
        .where(
          and(
            eq(driverPortalSessions.organizationId, ctx.organizationId),
            eq(driverPortalSessions.id, session.id),
          ),
        );
    }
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

/**
 * Answers the security question (postal code, else birth date) of the session's
 * person and opens the 24-hour window when right. Erasure-only sessions never
 * ask: their erasure needs no step-up.
 */
export async function confirmParticipantStepUpAnswer(
  db: Database,
  ctx: RequestContext,
  token: string,
  answer: string,
) {
  const session = await stepUpSession(db, ctx, token);
  if (!session || session.healthErasureOnly)
    return { confirmed: false, attemptsLeft: 0 };
  const result = await confirmParticipantChallenge(db, ctx, session, answer);
  return { confirmed: result.confirmed, attemptsLeft: result.attemptsLeft };
}
