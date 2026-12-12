import { participantAccessTokenPattern } from '@nennbox/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { hashPersonalLinkToken } from './personal-link-token.js';
import {
  deriveParticipantAccessToken,
  newParticipantAccessNonce,
  participantAccessKey,
} from './participant-access-key.js';
import { participantMailTokens } from './schema/participant-access.js';
import {
  driverPortalAuditEvents,
  driverPortalLinks,
  driverPortalSessions,
} from './schema/driver-portal.js';
import { registrationGroups, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import type { MailOutboxExecutor } from './mail-outbox.js';
import type { Database } from './database.js';

/** Transaction-scoped executor for access writes (revocations touch sessions and links). */
export type AccessWriteExecutor = Pick<
  Database,
  'execute' | 'insert' | 'select' | 'update'
>;

/** Personal mail links live 30 days, or until 14 days after the event ends when that is later (#291). */
export const PARTICIPANT_MAIL_TOKEN_TTL = 30 * 24 * 60 * 60_000;
/** Redeemed mail links keep the device signed in for 30 days, sliding. */
export const PARTICIPANT_SESSION_TTL = 30 * 24 * 60 * 60_000;
/** A freshly mailed link doubles as the step-up confirmation for sensitive actions. */
export const PARTICIPANT_STEP_UP_WINDOW = 15 * 60_000;
/** Step-up codes: 6 digits, 10 minutes, single use, five attempts. */
export const PARTICIPANT_STEP_UP_CODE_TTL = 10 * 60_000;
export const PARTICIPANT_STEP_UP_MAX_ATTEMPTS = 5;
/** At most three codes per session in 15 minutes: a code is a mail to the owner and a fresh set of guesses. */
export const PARTICIPANT_STEP_UP_MAX_REQUESTS = 3;
export const PARTICIPANT_STEP_UP_REQUEST_WINDOW = 15 * 60_000;
/** Mail flooding protection across every session of a registration group. */
export const PARTICIPANT_STEP_UP_GROUP_MAX_REQUESTS = 6;
export const PARTICIPANT_STEP_UP_GROUP_REQUEST_WINDOW = 60 * 60_000;
/** A correct security answer (postal code, else birth date) unlocks protected data for 24 hours. */
export const PARTICIPANT_CHALLENGE_STEP_UP_WINDOW = 24 * 60 * 60_000;
/** Wrong security answers per session, counted atomically; then only the mailed code is left. */
export const PARTICIPANT_CHALLENGE_MAX_ATTEMPTS = 5;
/**
 * Wrong security answers per registration group, across all sessions: a
 * personal link redeems into any number of sessions, so the per-session limit
 * alone would not stop guessing. At this count the question is locked for the
 * group HARD: there is no window that refills it. Only a mail code redeemed
 * in the owner's mailbox (or a correct answer before the lock) starts a new
 * count; the owner gets one info mail when the lock sets in (review #306 N-P2-1).
 */
export const PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES = 15;

export const participantAccessTokenSchema = participantAccessTokenPattern;

/** `t***@beispiel.de`: enough for the owner to recognize the mailbox, useless for anyone else. */
export const maskEmail = (email: string) => {
  const [local, domain] = email.split('@');
  return domain ? `${local!.slice(0, 1)}***@${domain}` : '***';
};

const mailTokenValidity = (eventEndsOn: string, now: Date) => {
  const byAge = now.getTime() + PARTICIPANT_MAIL_TOKEN_TTL;
  const byEvent =
    Date.parse(`${eventEndsOn}T23:59:59.999Z`) + 14 * 24 * 60 * 60_000;
  return new Date(Math.max(byAge, byEvent));
};

export type AuditAction =
  | 'logout'
  | 'logout-all'
  | 'redeem'
  | 'revoke'
  | 'step-up-request'
  | 'step-up-confirm'
  | 'step-up-fail'
  | 'challenge-confirm'
  | 'challenge-fail'
  | 'challenge-lock';

export const auditParticipantAccess = async (
  tx: MailOutboxExecutor,
  args: {
    organizationId: string;
    eventId: string;
    registrationGroupId: string;
    sessionId?: string | null;
    action: AuditAction;
    actor?: string;
  },
) => {
  const [row] = await tx
    .insert(driverPortalAuditEvents)
    .values({
      organizationId: args.organizationId,
      eventId: args.eventId,
      registrationGroupId: args.registrationGroupId,
      sessionId: args.sessionId ?? null,
      action: args.action,
      actor: args.actor ?? null,
    })
    .returning({ id: driverPortalAuditEvents.id });
  return row!.id;
};

const normalizeAddress = (address: string | null | undefined) =>
  (address ?? '').trim().toLowerCase();

/**
 * The address a registration group currently answers to: the group's contact
 * address, the person's own address as the fallback.
 */
export const currentGroupContactEmail = async (
  tx: MailOutboxExecutor,
  organizationId: string,
  eventId: string,
  registrationGroupId: string,
) => {
  const [row] = await tx
    .select({
      email: sql<
        string | null
      >`coalesce(${registrationGroups.contactEmail}, ${people.email})`,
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
        eq(registrationGroups.eventId, eventId),
        eq(registrationGroups.id, registrationGroupId),
      ),
    )
    .limit(1);
  return row?.email ?? null;
};

export interface MintedParticipantLink {
  /** The portal path of the event, never carrying the token. */
  path: string;
  tokenId: string | null;
  /** Public nonce for the outbox; the worker derives the token from it (#291, review P1-2). */
  accessNonce: string | null;
}

/**
 * The outbox variables of a mail that links into the participant area: the
 * plain path under the template's link variable and, when a credential was
 * minted, the nonce the worker turns into `#token=…` at send time. The token
 * itself never touches the outbox.
 */
export const participantLinkVariables = (
  minted: MintedParticipantLink | null,
  variable: 'portalUrl' | 'linkUrl',
  fallbackPath: string,
): Record<string, string> => ({
  [variable]: minted?.path ?? fallbackPath,
  ...(minted?.accessNonce ? { accessNonce: minted.accessNonce } : {}),
});

/**
 * Mints the personal link a participant mail carries. One token per mail: the
 * hash-at-rest design cannot reproduce an earlier link, and a fresh token per
 * mail keeps every mailed link valid for its full lifetime. Runs inside the
 * caller's transaction so a mail and its credential commit or roll back
 * together. Returns the token row id alongside the path so callers can build
 * a deterministic outbox idempotency key from it. The token is derived from a
 * nonce with the server key; callers store the nonce, never the token.
 *
 * Invariant: a token only ever goes to the registration group's current
 * contact address. A ticket reply to a co-driver, a parent or a mistyped or
 * outdated address gets the plain portal path (`tokenId: null`) and no
 * credential, so no mail can hand a group's access to another person (audit
 * 05.12.). Archived events get no token either. `null` means the event itself
 * is gone; callers then keep their own fallback.
 */
export async function mintParticipantMailLink(
  tx: MailOutboxExecutor,
  args: {
    organizationId: string;
    eventId: string;
    registrationGroupId: string;
    /** The address the mail goes to. */
    recipient: string | null | undefined;
  },
  now = new Date(),
): Promise<MintedParticipantLink | null> {
  const [event] = await tx
    .select({
      slug: events.slug,
      endsOn: events.endsOn,
      status: events.status,
    })
    .from(events)
    .where(
      and(
        eq(events.organizationId, args.organizationId),
        eq(events.id, args.eventId),
      ),
    )
    .limit(1)
    .for('share');
  if (!event) return null;
  const portalPath = `/events/${encodeURIComponent(event.slug)}/my-entry`;
  if (event.status === 'archived')
    return { path: portalPath, tokenId: null, accessNonce: null };
  // Event → group, including callers already holding these locks. NO KEY
  // UPDATE is compatible with FK KEY SHARE locks and avoids an upgrade to
  // UPDATE in challenge-lock notification callers.
  await tx
    .select({ id: registrationGroups.id })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, args.organizationId),
        eq(registrationGroups.eventId, args.eventId),
        eq(registrationGroups.id, args.registrationGroupId),
      ),
    )
    .for('no key update');
  const recipient = normalizeAddress(args.recipient);
  const current = normalizeAddress(
    await currentGroupContactEmail(
      tx,
      args.organizationId,
      args.eventId,
      args.registrationGroupId,
    ),
  );
  const key = participantAccessKey();
  const plain = { path: portalPath, tokenId: null, accessNonce: null };
  if (!key || !recipient || recipient !== current) return plain;
  const accessNonce = newParticipantAccessNonce();
  const tokenHash = hashPersonalLinkToken(
    deriveParticipantAccessToken(key, accessNonce),
  );
  const [created] = await tx
    .insert(participantMailTokens)
    .values({
      organizationId: args.organizationId,
      eventId: args.eventId,
      registrationGroupId: args.registrationGroupId,
      tokenHash,
      expiresAt: mailTokenValidity(event.endsOn, now),
    })
    .returning({ id: participantMailTokens.id });
  if (!created) return plain;
  return { path: portalPath, tokenId: created.id, accessNonce };
}

/**
 * Revokes every credential of one registration group: personal mail tokens,
 * legacy single-use links and all sessions. Used by the office revocation, the
 * contact address change and the participant's own "überall abmelden". Runs
 * inside the caller's transaction.
 */
export async function revokeParticipantGroupAccess(
  tx: AccessWriteExecutor,
  organizationId: string,
  args: {
    eventId: string;
    registrationGroupId: string;
    sessionId?: string | null;
    action: 'revoke' | 'logout-all';
    actor?: string;
  },
) {
  const now = new Date();
  await tx
    .update(participantMailTokens)
    .set({ revokedAt: now })
    .where(
      and(
        eq(participantMailTokens.organizationId, organizationId),
        eq(participantMailTokens.registrationGroupId, args.registrationGroupId),
        isNull(participantMailTokens.revokedAt),
      ),
    );
  await tx
    .update(driverPortalLinks)
    .set({ revokedAt: now })
    .where(
      and(
        eq(driverPortalLinks.organizationId, organizationId),
        eq(driverPortalLinks.registrationGroupId, args.registrationGroupId),
        isNull(driverPortalLinks.revokedAt),
        isNull(driverPortalLinks.consumedAt),
      ),
    );
  await tx
    .update(driverPortalSessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(driverPortalSessions.organizationId, organizationId),
        eq(driverPortalSessions.registrationGroupId, args.registrationGroupId),
        isNull(driverPortalSessions.revokedAt),
      ),
    );
  await auditParticipantAccess(tx, {
    organizationId,
    eventId: args.eventId,
    registrationGroupId: args.registrationGroupId,
    sessionId: args.sessionId ?? null,
    action: args.action,
    ...(args.actor === undefined ? {} : { actor: args.actor }),
  });
}
