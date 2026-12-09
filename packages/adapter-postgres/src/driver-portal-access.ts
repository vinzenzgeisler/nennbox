import { entryStatusCategory } from './entry-status-category.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { type CanonicalOrigin, type RequestContext } from '@nennbox/core';
import {
  createPersonalLinkToken,
  hashPersonalLinkToken,
} from './personal-link-token.js';
import {
  driverPortalAuditEvents,
  driverPortalLinks,
  driverPortalSessions,
} from './schema/driver-portal.js';
import { participantMailTokens } from './schema/participant-access.js';
import { entries } from './schema/entries.js';
import type { Database } from './database.js';
import { requestDriverPortalLink } from './driver-portal-request.js';
import {
  PARTICIPANT_SESSION_TTL,
  PARTICIPANT_STEP_UP_WINDOW,
  participantAccessTokenSchema,
} from './participant-access.js';
import {
  isArchiveReadOnlyError,
  lockEventShared,
} from './event-write-guard.js';
/** Classic single-use link sessions stay short-lived; personal mail link sessions slide for 30 days. */
const SESSION_TTL = 60 * 60_000;
/** Sliding renewal writes at most one update per day and session. */
const RENEWAL_THRESHOLD = PARTICIPANT_SESSION_TTL - 24 * 60 * 60_000;
export function createDriverPortalAccess(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
) {
  const tokenSession = async (
    ctx: RequestContext,
    token: string,
    activeOnly: boolean,
  ) => {
    if (!participantAccessTokenSchema.test(token)) return null;
    const [row] = await db
      .select({
        id: driverPortalSessions.id,
        groupId: driverPortalSessions.registrationGroupId,
        participantEmail: sql<
          string | null
        >`(select coalesce(g.contact_email,(select p.email from person p where p.organization_id=g.organization_id and p.id=g.person_id)) from registration_group g where g.organization_id=${driverPortalSessions.organizationId} and g.event_id=${driverPortalSessions.eventId} and g.id=${driverPortalSessions.registrationGroupId})`,
        healthErasureOnly: driverPortalSessions.healthErasureOnly,
        source: driverPortalSessions.source,
        expiresAt: driverPortalSessions.expiresAt,
        stepUpValid: sql<boolean>`(${driverPortalSessions.stepUpExpiresAt} is not null and ${driverPortalSessions.stepUpExpiresAt} > now())`,
        eventId: driverPortalSessions.eventId,
      })
      .from(driverPortalSessions)
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
          isNull(driverPortalSessions.revokedAt),
          activeOnly
            ? eq(driverPortalSessions.healthErasureOnly, false)
            : undefined,
          sql`${driverPortalSessions.expiresAt} > now()`,
          activeOnly
            ? sql`exists (select 1 from entry e join entry_workflow_revision r on r.organization_id=e.organization_id and r.id=e.workflow_revision_id where e.organization_id=${driverPortalSessions.organizationId} and e.event_id=${driverPortalSessions.eventId} and e.registration_group_id=${driverPortalSessions.registrationGroupId} and e.deleted_at is null and ${entryStatusCategory(sql`e.organization_id`, sql`e.workflow_revision_id`, sql`e.acceptance_status`)} <> 'withdrawn')`
            : undefined,
        ),
      )
      .limit(1);
    if (
      row &&
      row.source === 'mail-link' &&
      !row.healthErasureOnly &&
      row.expiresAt.getTime() - Date.now() < RENEWAL_THRESHOLD
    ) {
      // Sliding 30-day device session: activity renews it, at most one write
      // per day. A narrowed (erasure-only) session never grows again.
      await db
        .update(driverPortalSessions)
        .set({
          lastSeenAt: new Date(),
          expiresAt: new Date(Date.now() + PARTICIPANT_SESSION_TTL),
        })
        .where(
          and(
            eq(driverPortalSessions.organizationId, ctx.organizationId),
            eq(driverPortalSessions.id, row.id),
            isNull(driverPortalSessions.revokedAt),
          ),
        )
        .catch(() => undefined);
    }
    return row ?? null;
  };
  const session = (ctx: RequestContext, token: string) =>
    tokenSession(ctx, token, true);
  const owned = async (
    ctx: RequestContext,
    token: string,
    entryId: string,
    activeOnly: boolean,
  ) => {
    const access = await tokenSession(ctx, token, activeOnly);
    if (!access) return null;
    const [entry] = await db
      .select({
        id: entries.id,
        eventId: entries.eventId,
        groupId: entries.registrationGroupId,
        status: entries.acceptanceStatus,
        statusCategory: entryStatusCategory(),
      })
      .from(entries)
      .where(
        and(
          eq(entries.organizationId, ctx.organizationId),
          eq(entries.eventId, access.eventId),
          eq(entries.registrationGroupId, access.groupId),
          eq(entries.id, entryId),
          isNull(entries.deletedAt),
        ),
      )
      .limit(1);
    return entry ?? null;
  };
  /** The fresh-link step-up: a link no older than 15 minutes vouches for the mailbox. */
  const stepUpFromLink = (linkCreatedAt: Date) => {
    const until = linkCreatedAt.getTime() + PARTICIPANT_STEP_UP_WINDOW;
    return until > Date.now() ? new Date(until) : null;
  };
  const hasActiveEntry = async (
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
  return {
    session,
    /**
     * Any live session of this tenant, erasure-only or not. Routes use it to
     * decide step-up enforcement; it authorizes nothing by itself.
     */
    anySession: (ctx: RequestContext, token: string) =>
      tokenSession(ctx, token, false),
    healthErasureSession: async (ctx: RequestContext, token: string) => {
      const access = await tokenSession(ctx, token, false);
      return access?.healthErasureOnly ? access : null;
    },
    ownsEntry: (ctx: RequestContext, token: string, entryId: string) =>
      owned(ctx, token, entryId, true),
    // Withdrawal denies ordinary portal access; this scope only authorizes erasure.
    ownsHealthEntry: (ctx: RequestContext, token: string, entryId: string) =>
      owned(ctx, token, entryId, false),
    /** Revokes the presented session of this tenant and records it; unknown or already dead tokens are a no-op. */
    async logout(ctx: RequestContext, token: string) {
      if (!participantAccessTokenSchema.test(token)) return false;
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(driverPortalSessions)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(driverPortalSessions.organizationId, ctx.organizationId),
              eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
              isNull(driverPortalSessions.revokedAt),
              sql`${driverPortalSessions.expiresAt} > now()`,
            ),
          )
          .returning({
            id: driverPortalSessions.id,
            eventId: driverPortalSessions.eventId,
            groupId: driverPortalSessions.registrationGroupId,
          });
        if (!row) return false;
        await tx.insert(driverPortalAuditEvents).values({
          organizationId: ctx.organizationId,
          eventId: row.eventId,
          registrationGroupId: row.groupId,
          sessionId: row.id,
          action: 'logout',
        });
        return true;
      });
    },
    request: (
      ctx: RequestContext,
      eventSlug: string,
      email: string,
      locale: 'de' | 'en',
    ) =>
      requestDriverPortalLink(
        db,
        canonicalOrigin,
        ctx,
        eventSlug,
        email,
        locale,
      ),
    /**
     * Exchanges a mailed token for a device session. Personal mail tokens are
     * multi-use while they live (#291); legacy single-use links keep working
     * until they expire. Unknown, dead, revoked and archived-event tokens all
     * answer alike.
     */
    async redeem(ctx: RequestContext, token: string) {
      if (!participantAccessTokenSchema.test(token)) return null;
      const tokenHash = hashPersonalLinkToken(token);
      return db
        .transaction(async (tx) => {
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
          if (mail) {
            if (
              (await lockEventShared(tx, ctx.organizationId, mail.eventId)) !==
              'writable'
            )
              return null;
            if (
              !(await hasActiveEntry(
                tx,
                ctx.organizationId,
                mail.eventId,
                mail.groupId,
              ))
            )
              return null;
            const sessionToken = createPersonalLinkToken(
              PARTICIPANT_SESSION_TTL,
            );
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
            await tx.insert(driverPortalAuditEvents).values({
              organizationId: ctx.organizationId,
              eventId: mail.eventId,
              registrationGroupId: mail.groupId,
              sessionId: created!.id,
              action: 'redeem',
            });
            return {
              token: sessionToken.token,
              source: 'mail-link' as const,
              maxAgeSeconds: PARTICIPANT_SESSION_TTL / 1000,
            };
          }
          // Archived events never open a portal session. Check before any write and
          // answer like an unknown link; the link is left untouched.
          const [pending] = await tx
            .select({
              eventId: driverPortalLinks.eventId,
              createdAt: driverPortalLinks.createdAt,
            })
            .from(driverPortalLinks)
            .where(
              and(
                eq(driverPortalLinks.organizationId, ctx.organizationId),
                eq(driverPortalLinks.tokenHash, tokenHash),
                isNull(driverPortalLinks.consumedAt),
                isNull(driverPortalLinks.revokedAt),
                sql`${driverPortalLinks.expiresAt} > now()`,
              ),
            )
            .limit(1);
          if (!pending) return null;
          if (
            (await lockEventShared(tx, ctx.organizationId, pending.eventId)) !==
            'writable'
          )
            return null;
          const [link] = await tx
            .update(driverPortalLinks)
            .set({ consumedAt: new Date() })
            .where(
              and(
                eq(driverPortalLinks.organizationId, ctx.organizationId),
                eq(driverPortalLinks.tokenHash, tokenHash),
                isNull(driverPortalLinks.consumedAt),
                isNull(driverPortalLinks.revokedAt),
                sql`${driverPortalLinks.expiresAt} > now()`,
              ),
            )
            .returning({
              eventId: driverPortalLinks.eventId,
              groupId: driverPortalLinks.registrationGroupId,
              createdAt: driverPortalLinks.createdAt,
            });
          if (!link) return null;
          if (
            !(await hasActiveEntry(
              tx,
              ctx.organizationId,
              link.eventId,
              link.groupId,
            ))
          )
            return null;
          const sessionToken = createPersonalLinkToken(SESSION_TTL);
          const [created] = await tx
            .insert(driverPortalSessions)
            .values({
              organizationId: ctx.organizationId,
              eventId: link.eventId,
              registrationGroupId: link.groupId,
              tokenHash: sessionToken.tokenHash,
              expiresAt: sessionToken.expiresAt,
              source: 'magic-link',
              stepUpExpiresAt: stepUpFromLink(link.createdAt),
            })
            .returning({ id: driverPortalSessions.id });
          await tx.insert(driverPortalAuditEvents).values({
            organizationId: ctx.organizationId,
            eventId: link.eventId,
            registrationGroupId: link.groupId,
            sessionId: created!.id,
            action: 'redeem',
          });
          return {
            token: sessionToken.token,
            source: 'magic-link' as const,
            maxAgeSeconds: SESSION_TTL / 1000,
          };
        })
        .catch((error: unknown) => {
          if (isArchiveReadOnlyError(error)) return null;
          throw error;
        });
    },
  };
}
