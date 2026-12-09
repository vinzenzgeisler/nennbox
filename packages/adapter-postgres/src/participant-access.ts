import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import {
  createPersonalLinkToken,
  hashPersonalLinkToken,
} from './personal-link-token.js';
import {
  participantMailTokens,
  participantStepUpCodes,
} from './schema/participant-access.js';
import {
  driverPortalAuditEvents,
  driverPortalLinks,
  driverPortalSessions,
} from './schema/driver-portal.js';
import { people, registrationGroups } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox, type MailOutboxExecutor } from './mail-outbox.js';
import type { Database } from './database.js';

/** Transaction-scoped executor for access writes (revocations touch sessions and links). */
type AccessWriteExecutor = Pick<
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

export const participantAccessTokenSchema = /^[A-Za-z0-9_-]{40,64}$/;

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

type AuditAction =
  | 'logout'
  | 'logout-all'
  | 'redeem'
  | 'revoke'
  | 'step-up-request'
  | 'step-up-confirm';

const audit = async (
  tx: MailOutboxExecutor,
  args: {
    organizationId: string;
    eventId: string;
    registrationGroupId: string;
    sessionId?: string | null;
    action: AuditAction;
  },
) => {
  await tx.insert(driverPortalAuditEvents).values({
    organizationId: args.organizationId,
    eventId: args.eventId,
    registrationGroupId: args.registrationGroupId,
    sessionId: args.sessionId ?? null,
    action: args.action,
  });
};

/**
 * Mints the personal link a participant mail carries. One token per mail: the
 * hash-at-rest design cannot reproduce an earlier link, and a fresh token per
 * mail keeps every mailed link valid for its full lifetime. Runs inside the
 * caller's transaction so a mail and its credential commit or roll back
 * together.
 */
export async function mintParticipantMailLink(
  tx: MailOutboxExecutor,
  args: {
    organizationId: string;
    eventId: string;
    registrationGroupId: string;
  },
  now = new Date(),
): Promise<string | null> {
  const [event] = await tx
    .select({ slug: events.slug, endsOn: events.endsOn })
    .from(events)
    .where(
      and(
        eq(events.organizationId, args.organizationId),
        eq(events.id, args.eventId),
      ),
    )
    .limit(1);
  if (!event) return null;
  const { token, tokenHash } = createPersonalLinkToken(
    PARTICIPANT_MAIL_TOKEN_TTL,
    now,
  );
  await tx.insert(participantMailTokens).values({
    organizationId: args.organizationId,
    eventId: args.eventId,
    registrationGroupId: args.registrationGroupId,
    tokenHash,
    expiresAt: mailTokenValidity(event.endsOn, now),
  });
  return `/events/${encodeURIComponent(event.slug)}/my-entry#token=${encodeURIComponent(token)}`;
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
  await audit(tx, {
    organizationId,
    eventId: args.eventId,
    registrationGroupId: args.registrationGroupId,
    sessionId: args.sessionId ?? null,
    action: args.action,
  });
}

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
  const resendTarget = async (ctx: RequestContext, token: string) => {
    if (!participantAccessTokenSchema.test(token)) return null;
    const [row] = await db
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
          eq(
            registrationGroups.id,
            participantMailTokens.registrationGroupId,
          ),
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
        source: driverPortalSessions.source,
        healthErasureOnly: driverPortalSessions.healthErasureOnly,
        stepUpExpiresAt: driverPortalSessions.stepUpExpiresAt,
        expiresAt: driverPortalSessions.expiresAt,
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
    async resendLink(ctx: RequestContext, token: string, locale: 'de' | 'en') {
      const origin = await resolveCanonicalOrigin(canonicalOrigin, ctx);
      if (!origin) return null;
      const row = await resendTarget(ctx, token);
      if (!row?.contactEmail) return null;
      // One fresh link per minute and group, whatever the presented token's
      // state: a spammed resend never floods the mailbox.
      const [recent] = await db
        .select({ id: participantMailTokens.id })
        .from(participantMailTokens)
        .where(
          and(
            eq(participantMailTokens.organizationId, ctx.organizationId),
            eq(participantMailTokens.registrationGroupId, row.groupId),
            sql`${participantMailTokens.createdAt} > now() - interval '1 minute'`,
          ),
        )
        .limit(1);
      if (recent) return { maskedEmail: maskEmail(row.contactEmail) };
      const mailed = await db.transaction(async (tx) => {
        const path = await mintParticipantMailLink(tx, {
          organizationId: ctx.organizationId,
          eventId: row.eventId,
          registrationGroupId: row.groupId,
        });
        if (!path) return false;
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
            idempotencyKey: `driver-portal-resend:${row.groupId}:${crypto.randomUUID()}`,
            variables: {
              recipientName: row.firstName,
              eventName: row.eventName,
              linkUrl: new URL(path, origin).toString(),
            },
          },
          tx,
        );
        return true;
      });
      return mailed ? { maskedEmail: maskEmail(row.contactEmail) } : null;
    },
    /**
     * Mails a fresh 6-digit code to the group's contact address. The session
     * names the group; the code never travels in a URL.
     */
    async requestStepUp(
      ctx: RequestContext,
      token: string,
      locale: 'de' | 'en',
    ) {
      const session = await sessionRow(ctx, token);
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
      await db.transaction(async (tx) => {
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
        await tx.insert(participantStepUpCodes).values({
          organizationId: ctx.organizationId,
          sessionId: session.id,
          codeHash: hashPersonalLinkToken(code),
          expiresAt: new Date(now.getTime() + PARTICIPANT_STEP_UP_CODE_TTL),
        });
        await audit(tx, {
          organizationId: ctx.organizationId,
          eventId: session.eventId,
          registrationGroupId: session.groupId,
          sessionId: session.id,
          action: 'step-up-request',
        });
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
            idempotencyKey: `driver-portal-stepup:${session.id}:${now.getTime()}`,
            variables: {
              recipientName: target.firstName,
              eventName: target.eventName,
              code,
            },
          },
          tx,
        );
      });
      return true;
    },
    /** Confirms a step-up code and opens the 15-minute window for sensitive actions. */
    async confirmStepUp(ctx: RequestContext, token: string, code: string) {
      const session = await sessionRow(ctx, token);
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
        if (!row || row.attempts >= PARTICIPANT_STEP_UP_MAX_ATTEMPTS)
          return false;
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
            stepUpExpiresAt: new Date(
              now.getTime() + PARTICIPANT_STEP_UP_WINDOW,
            ),
          })
          .where(
            and(
              eq(driverPortalSessions.organizationId, ctx.organizationId),
              eq(driverPortalSessions.id, session.id),
            ),
          );
        await audit(tx, {
          organizationId: ctx.organizationId,
          eventId: session.eventId,
          registrationGroupId: session.groupId,
          sessionId: session.id,
          action: 'step-up-confirm',
        });
        return true;
      });
    },
  };
}
export type ParticipantAccess = ReturnType<typeof createParticipantAccess>;
