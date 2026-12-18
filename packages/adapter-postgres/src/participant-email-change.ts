import { resolveParticipantLocale } from '@nennbox/contracts';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ParticipantEmailChangeRepository } from '@nennbox/core';
import type { Database } from './database.js';
import {
  emailChangeContext,
  emailAlreadyUsed,
} from './participant-email-change-context.js';
import { participantEmailChanges as pending } from './schema/participant-email-change.js';
import { registrationGroups } from './schema/entries.js';
import { revokeParticipantGroupAccess } from './participant-access-token.js';
import { participantStepUpCodes } from './schema/participant-access.js';
import {
  participantAccessKey,
  newParticipantAccessNonce,
  deriveParticipantEmailChangeCode,
  hashParticipantEmailChangeCode,
} from './participant-access-key.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import { emailOutbox } from './mail-schema.js';

const emailSchema = z.string().trim().email().max(254).toLowerCase();
const TTL = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_REQUESTS = 3;

export function createParticipantEmailChange(
  db: Database,
): ParticipantEmailChangeRepository {
  return {
    async requestEmailChange(ctx, token, email, locale) {
      return db.transaction(async (tx) => {
        const current = await emailChangeContext(tx, ctx, token);
        if (!current || current === 'step_up_required') return current ?? false;
        const key = participantAccessKey();
        const parsed = emailSchema.safeParse(email);
        if (!key || !parsed.success || !current.email) return false;
        const { group, session, event } = current;
        const normalized = parsed.data;
        const groupScope = and(
          eq(pending.organizationId, ctx.organizationId),
          eq(pending.registrationGroupId, group.id),
        );
        const [recent] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(emailOutbox)
          .where(
            and(
              eq(emailOutbox.organizationId, ctx.organizationId),
              eq(emailOutbox.registrationGroupId, group.id),
              eq(emailOutbox.templateKey, 'driver-portal-email-change'),
              sql`${emailOutbox.createdAt} > now() - interval '1 hour'`,
            ),
          );
        if (
          (recent?.n ?? 0) >= MAX_REQUESTS ||
          normalized === current.email.trim().toLowerCase() ||
          (await emailAlreadyUsed(
            tx,
            ctx.organizationId,
            event.id,
            group.id,
            normalized,
          ))
        )
          return false;
        const nonce = newParticipantAccessNonce();
        const code = deriveParticipantEmailChangeCode(key, nonce);
        const now = new Date();
        await tx
          .update(pending)
          .set({ consumedAt: now })
          .where(and(groupScope, isNull(pending.consumedAt)));
        const [created] = await tx
          .insert(pending)
          .values({
            organizationId: ctx.organizationId,
            eventId: event.id,
            registrationGroupId: group.id,
            sessionId: session.id,
            email: normalized,
            oldEmail: current.email,
            locale,
            codeHash: hashParticipantEmailChangeCode(key, session.id, code),
            expiresAt: new Date(now.getTime() + TTL),
          })
          .returning({ id: pending.id });
        await enqueueMailOutbox(
          db,
          ctx.organizationId,
          {
            eventId: event.id,
            registrationGroupId: group.id,
            templateKey: 'driver-portal-email-change',
            templateVersion: 1,
            locale,
            recipient: normalized,
            idempotencyKey: `email-change:${created!.id}`,
            variables: {
              recipientName: current.name,
              eventName: event.name,
              accessNonce: nonce,
            },
          },
          tx,
        );
        return true;
      });
    },
    async confirmEmailChange(ctx, token, code) {
      return db.transaction(async (tx) => {
        const current = await emailChangeContext(tx, ctx, token);
        if (!current || current === 'step_up_required') return current ?? false;
        const key = participantAccessKey();
        if (!key) return false;
        const { group, session, event } = current;
        const groupScope = and(
          eq(pending.organizationId, ctx.organizationId),
          eq(pending.registrationGroupId, group.id),
        );
        const [row] = await tx
          .select()
          .from(pending)
          .where(
            and(
              groupScope,
              eq(pending.sessionId, session.id),
              isNull(pending.consumedAt),
              sql`${pending.expiresAt} > clock_timestamp()`,
              sql`${pending.attempts} < ${MAX_ATTEMPTS}`,
            ),
          )
          .orderBy(desc(pending.createdAt))
          .limit(1)
          .for('update');
        if (!row) return false;
        await tx
          .update(pending)
          .set({ attempts: sql`${pending.attempts} + 1` })
          .where(eq(pending.id, row.id));
        if (
          !/^\d{6}$/.test(code) ||
          row.codeHash !==
            hashParticipantEmailChangeCode(key, session.id, code) ||
          row.oldEmail !== current.email ||
          (await emailAlreadyUsed(
            tx,
            ctx.organizationId,
            event.id,
            group.id,
            row.email,
          ))
        )
          return false;
        const now = new Date();
        await tx
          .update(registrationGroups)
          .set({ contactEmail: row.email })
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, group.id),
            ),
          );
        await tx
          .update(pending)
          .set({ consumedAt: now })
          .where(and(groupScope, isNull(pending.consumedAt)));
        // Every old credential goes away, including the confirming session and unredeemed links.
        await revokeParticipantGroupAccess(tx, ctx.organizationId, {
          eventId: event.id,
          registrationGroupId: group.id,
          sessionId: session.id,
          action: 'revoke',
          actor: 'driver-portal',
        });
        // Only independent passenger links actually mailed to the former
        // group mailbox are affected; a passenger's own mailbox stays valid.
        await tx.execute(sql`update entry_passenger_link l set revoked_at=${now}
          where l.organization_id=${ctx.organizationId} and l.revoked_at is null
          and exists(select 1 from entry_passenger p join entry e
            on e.organization_id=p.organization_id and e.id=p.entry_id
            where p.organization_id=l.organization_id and p.id=l.passenger_id
            and e.registration_group_id=${group.id})
          and exists(select 1 from email_outbox m
            where m.organization_id=l.organization_id
            and m.idempotency_key='passenger-link:' || l.id::text
            and lower(trim(m.recipient))=lower(trim(${row.oldEmail})))`);
        await tx
          .update(participantStepUpCodes)
          .set({ consumedAt: now })
          .where(
            and(
              eq(participantStepUpCodes.organizationId, ctx.organizationId),
              sql`${participantStepUpCodes.sessionId} in (select id from driver_portal_session where organization_id=${ctx.organizationId} and registration_group_id=${group.id})`,
              isNull(participantStepUpCodes.consumedAt),
            ),
          );
        await enqueueMailOutbox(
          db,
          ctx.organizationId,
          {
            eventId: event.id,
            registrationGroupId: group.id,
            templateKey: 'driver-portal-email-changed',
            templateVersion: 1,
            locale: resolveParticipantLocale(row.locale),
            recipient: row.oldEmail,
            idempotencyKey: `email-changed:${row.id}`,
            variables: { recipientName: current.name, eventName: event.name },
          },
          tx,
        );
        return true;
      });
    },
  };
}
