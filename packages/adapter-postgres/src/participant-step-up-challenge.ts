import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import {
  auditParticipantAccess,
  PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES,
  PARTICIPANT_CHALLENGE_MAX_ATTEMPTS,
  PARTICIPANT_CHALLENGE_STEP_UP_WINDOW,
} from './participant-access-token.js';
import { driverPortalSessions } from './schema/driver-portal.js';
import {
  failuresSinceReset,
  notifyChallengeLocked,
} from './participant-challenge-lock.js';
import { registrationGroups, people } from './schema/entries.js';
import { lockEventShared } from './guards/event-write-guard.js';
import { events } from './schema/organization.js';
import type { Database } from './database.js';

/**
 * What the security question asks for (#291, owner decision 10.12.): the
 * postal code of the address on record; without an address the birth date;
 * with neither, only the mailed code remains.
 */
export type StepUpChallengeKind = 'postalCode' | 'dateOfBirth' | 'code';

export interface StepUpChallenge {
  kind: StepUpChallengeKind;
  /** Wrong answers still allowed; 0 means only the mailed code is left. */
  attemptsLeft: number;
}

/** Spaces, hyphens and case do not matter for a postal code. */
export const normalizePostalCode = (value: string | null | undefined) =>
  (value ?? '')
    .normalize('NFKC')
    .replace(/[\s\-\u2010-\u2015\u2212]+/g, '')
    .toLowerCase();

/**
 * Normalizes a typed answer against the stored code. A leading country
 * prefix of 1-3 letters ("D-12345", "CH 8000") is dropped, but only when the
 * stored code starts with a digit, so letter-bearing formats keep working.
 */
export const normalizePostalAnswer = (
  answer: string | null | undefined,
  stored: string | null | undefined,
) => {
  const reference = normalizePostalCode(stored);
  const typed = normalizePostalCode(answer);
  if (!/^\d/.test(reference)) return typed;
  return typed.replace(/^[a-z]{1,3}(?=\d)/, '');
};

/** ISO `JJJJ-MM-TT` (date field) or `TT.MM.JJJJ` (typed); anything else never matches. */
export const normalizeBirthDate = (value: string | null | undefined) => {
  const text = (value ?? '').normalize('NFKC').replace(/\s+/g, '');
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const parts = iso
    ? { y: iso[1]!, m: iso[2]!, d: iso[3]! }
    : german
      ? { y: german[3]!, m: german[2]!, d: german[1]! }
      : null;
  if (!parts) return '';
  return `${parts.y}-${parts.m.padStart(2, '0')}-${parts.d.padStart(2, '0')}`;
};

const digest = (value: string) => createHash('sha256').update(value).digest();
/** Compares equal-length digests, so the answer's length and content leak no timing. */
const sameAnswer = (given: string, stored: string) =>
  stored !== '' && timingSafeEqual(digest(given), digest(stored));

type Reader = Pick<Database, 'select'>;

/**
 * The reference values of the person whose data the session shows. The
 * registration group names exactly one person: every entry of the group has
 * that person as driver (foreign key `entry_org_group_fk`) and the group's
 * address belongs to them. A co-driver has no data in this session and her own
 * access path, so no other person's postal code or birth date can ever be the
 * reference for this question.
 */
const referenceOf = async (
  db: Reader,
  organizationId: string,
  groupId: string,
) => {
  const [row] = await db
    .select({
      postalCode: registrationGroups.postalCode,
      dateOfBirth: people.dateOfBirth,
    })
    .from(registrationGroups)
    .innerJoin(
      people,
      and(
        eq(people.organizationId, registrationGroups.organizationId),
        eq(people.id, registrationGroups.personId),
      ),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    )
    .limit(1);
  return row ?? null;
};

const kindOf = (
  reference: { postalCode: string | null; dateOfBirth: string | null } | null,
): StepUpChallengeKind =>
  normalizePostalCode(reference?.postalCode) !== ''
    ? 'postalCode'
    : normalizeBirthDate(reference?.dateOfBirth) !== ''
      ? 'dateOfBirth'
      : 'code';

/** Hard lock: no time window, only a redeemed mail code (or a right answer) starts a new count. */
const groupFailures = async (
  db: Reader,
  organizationId: string,
  groupId: string,
) => {
  const [row] = await db
    .select({ n: failuresSinceReset(organizationId, groupId) })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    );
  return row?.n ?? 0;
};

const attemptsLeft = (sessionAttempts: number, failures: number) =>
  Math.max(
    0,
    Math.min(
      PARTICIPANT_CHALLENGE_MAX_ATTEMPTS - sessionAttempts,
      PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES - failures,
    ),
  );

/**
 * The question the portal asks for one session, or `code` when none can be
 * asked (nothing on record, attempts used up). Names the kind of question,
 * never a value.
 */
export async function loadStepUpChallenge(
  db: Reader,
  organizationId: string,
  session: { id: string; groupId: string },
): Promise<StepUpChallenge> {
  const [row] = await db
    .select({ attempts: driverPortalSessions.challengeAttempts })
    .from(driverPortalSessions)
    .where(
      and(
        eq(driverPortalSessions.organizationId, organizationId),
        eq(driverPortalSessions.id, session.id),
      ),
    )
    .limit(1);
  const [event] = await db
    .select({ status: events.status })
    .from(registrationGroups)
    .innerJoin(
      events,
      and(
        eq(events.organizationId, registrationGroups.organizationId),
        eq(events.id, registrationGroups.eventId),
      ),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, session.groupId),
      ),
    )
    .limit(1);
  // Nothing can be answered on a read-only event: only the code way is shown.
  if (event?.status === 'archived') return { kind: 'code', attemptsLeft: 0 };
  const left = attemptsLeft(
    row?.attempts ?? PARTICIPANT_CHALLENGE_MAX_ATTEMPTS,
    await groupFailures(db, organizationId, session.groupId),
  );
  const kind =
    left > 0
      ? kindOf(await referenceOf(db, organizationId, session.groupId))
      : 'code';
  return { kind, attemptsLeft: kind === 'code' ? 0 : left };
}

/**
 * Checks the answer to the security question and, when right, opens the
 * 24-hour step-up window. Server side, normalized, one answer shape: a wrong
 * answer never says which part was off. Wrong answers count atomically per
 * session (five) and per group (fifteen, then HARD locked until a mail code
 * is redeemed, with a one-time info mail to the owner); every failure is an
 * audit event without the answer.
 */
export async function confirmParticipantChallenge(
  db: Database,
  ctx: RequestContext,
  session: { id: string; eventId: string; groupId: string },
  answer: string,
): Promise<StepUpChallenge & { confirmed: boolean }> {
  const refused = { confirmed: false, kind: 'code', attemptsLeft: 0 } as const;
  return db.transaction(async (tx) => {
    // Archived events are read-only: refuse before anything is counted or
    // written, instead of failing on the archive guard (review #306 N-P2-2).
    if (
      (await lockEventShared(tx, ctx.organizationId, session.eventId)) !==
      'writable'
    )
      return refused;
    // One attempt at a time per group, so the counts below hold under
    // concurrency; `no key update` does not block the group's entries.
    await tx
      .select({ id: registrationGroups.id })
      .from(registrationGroups)
      .where(
        and(
          eq(registrationGroups.organizationId, ctx.organizationId),
          eq(registrationGroups.id, session.groupId),
        ),
      )
      .for('no key update');
    const kind = kindOf(
      await referenceOf(tx, ctx.organizationId, session.groupId),
    );
    if (kind === 'code') return refused;
    const failures = await groupFailures(
      tx,
      ctx.organizationId,
      session.groupId,
    );
    if (failures >= PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES) return refused;
    // The attempt is counted first: the sixth finds no row to count on.
    const [counted] = await tx
      .update(driverPortalSessions)
      .set({
        challengeAttempts: sql`${driverPortalSessions.challengeAttempts} + 1`,
      })
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.id, session.id),
          isNull(driverPortalSessions.revokedAt),
          sql`${driverPortalSessions.challengeAttempts} < ${PARTICIPANT_CHALLENGE_MAX_ATTEMPTS}`,
        ),
      )
      .returning({ attempts: driverPortalSessions.challengeAttempts });
    if (!counted) return refused;
    const reference = await referenceOf(
      tx,
      ctx.organizationId,
      session.groupId,
    );
    const right =
      kind === 'postalCode'
        ? sameAnswer(
            normalizePostalAnswer(answer, reference?.postalCode),
            normalizePostalCode(reference?.postalCode),
          )
        : sameAnswer(
            normalizeBirthDate(answer),
            normalizeBirthDate(reference?.dateOfBirth),
          );
    const audit = (action: 'challenge-confirm' | 'challenge-fail') =>
      auditParticipantAccess(tx, {
        organizationId: ctx.organizationId,
        eventId: session.eventId,
        registrationGroupId: session.groupId,
        sessionId: session.id,
        action,
      });
    if (!right) {
      await audit('challenge-fail');
      if (failures + 1 === PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES)
        await notifyChallengeLocked(tx, {
          organizationId: ctx.organizationId,
          eventId: session.eventId,
          groupId: session.groupId,
          sessionId: session.id,
        });
      return {
        confirmed: false,
        kind,
        attemptsLeft: attemptsLeft(counted.attempts, failures + 1),
      };
    }
    await tx
      .update(driverPortalSessions)
      .set({
        challengeAttempts: 0,
        stepUpExpiresAt: sql`greatest(coalesce(${driverPortalSessions.stepUpExpiresAt}, now()), now() + ${`${PARTICIPANT_CHALLENGE_STEP_UP_WINDOW / 60_000} minutes`}::interval)`,
      })
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.id, session.id),
        ),
      );
    await audit('challenge-confirm');
    return {
      confirmed: true,
      kind,
      attemptsLeft: PARTICIPANT_CHALLENGE_MAX_ATTEMPTS,
    };
  });
}
