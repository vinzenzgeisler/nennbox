import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  patchForChange,
  healthChangeKeys,
  readChangeValue,
  sameChangeValue,
  type ChangeRightKey,
  type ChangeValue,
  type EntryChange,
  type EntryChangeRepository,
} from '@nennbox/core';
import type { Database } from './database.js';
import { hasHealthConsent, lockChangeSource } from './entry-change-context.js';
import { changeWouldMergeParticipants } from './entry-change-distinct.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { queueChangeDecisionMail } from './entry-change-mail.js';
import { entryChangeRequests } from './schema/entry-change.js';
import { entries, people, vehicles } from './schema/entries.js';
import {
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';

type Row = typeof entryChangeRequests.$inferSelect;

/** Replaces a stored `issuer|subject` actor with the member's name when the organization knows it. */
export async function actorDisplayNames(
  db: Pick<Database, 'select'>,
  organizationId: string,
  actors: string[],
): Promise<Map<string, string>> {
  const pattern = /^(.+)[#|]([^#|]+)$/;
  const subjects = actors.flatMap((actor) => {
    const match = pattern.exec(actor);
    return match ? [match[2]!] : [];
  });
  if (!subjects.length) return new Map();
  const members = await db
    .select({
      issuer: userIdentities.issuer,
      subject: userIdentities.subject,
      displayName: userIdentities.displayName,
      email: userIdentities.email,
    })
    .from(userIdentities)
    .innerJoin(
      organizationMemberships,
      and(
        eq(organizationMemberships.userIdentityId, userIdentities.id),
        eq(organizationMemberships.organizationId, organizationId),
      ),
    )
    .where(inArray(userIdentities.subject, subjects));
  return new Map(
    members.flatMap((member) => {
      const name = member.displayName?.trim() || member.email?.trim();
      return name
        ? [
            [`${member.issuer}#${member.subject}`, name] as const,
            [`${member.issuer}|${member.subject}`, name] as const,
          ]
        : [];
    }),
  );
}

export const changeFromRow = (
  row: Row,
  decidedBy: string | null = row.decidedBy,
): EntryChange => ({
  id: row.id,
  entryId: row.entryId,
  eventId: row.eventId,
  fieldKey: row.fieldKey as ChangeRightKey,
  oldValue: row.oldValue,
  newValue: row.newValue,
  status: row.status as EntryChange['status'],
  requestedAt: row.requestedAt.toISOString(),
  decidedAt: row.decidedAt?.toISOString() ?? null,
  decidedBy,
  decisionReason: row.decisionReason,
});

export function createEntryChangeRepository(
  db: Database,
): EntryChangeRepository {
  return {
    async list(ctx, filter) {
      const rows = await db
        .select({
          change: entryChangeRequests,
          firstName: people.firstName,
          lastName: people.lastName,
          startNumber: entries.assignedStartNumber,
          make: vehicles.make,
          model: vehicles.model,
        })
        .from(entryChangeRequests)
        .innerJoin(
          entries,
          and(
            eq(entries.organizationId, entryChangeRequests.organizationId),
            eq(entries.id, entryChangeRequests.entryId),
          ),
        )
        .innerJoin(
          people,
          and(
            eq(people.organizationId, entries.organizationId),
            eq(people.id, entries.driverPersonId),
          ),
        )
        .innerJoin(
          vehicles,
          and(
            eq(vehicles.organizationId, entries.organizationId),
            eq(vehicles.id, entries.vehicleId),
          ),
        )
        .where(
          and(
            eq(entryChangeRequests.organizationId, ctx.organizationId),
            filter.eventId
              ? eq(entryChangeRequests.eventId, filter.eventId)
              : undefined,
            filter.entryId
              ? eq(entryChangeRequests.entryId, filter.entryId)
              : undefined,
            filter.status
              ? eq(entryChangeRequests.status, filter.status)
              : undefined,
          ),
        )
        .orderBy(
          filter.status === 'pending'
            ? asc(entryChangeRequests.requestedAt)
            : desc(entryChangeRequests.requestedAt),
        )
        .limit(500);
      const names = await actorDisplayNames(
        db,
        ctx.organizationId,
        rows.flatMap((row) =>
          row.change.decidedBy ? [row.change.decidedBy] : [],
        ),
      );
      return rows.map((row) => ({
        ...changeFromRow(
          row.change,
          row.change.decidedBy
            ? (names.get(row.change.decidedBy) ?? row.change.decidedBy)
            : null,
        ),
        participant: {
          name: `${row.firstName} ${row.lastName}`,
          startNumber: row.startNumber,
          vehicle: `${row.make} ${row.model}`,
        },
      }));
    },
    async pendingCounts(ctx, eventId) {
      const rows = await db
        .select({
          entryId: entryChangeRequests.entryId,
          count: sql<number>`count(*)::int`,
          oldestAt: sql<Date>`min(${entryChangeRequests.requestedAt})`,
        })
        .from(entryChangeRequests)
        .where(
          and(
            eq(entryChangeRequests.organizationId, ctx.organizationId),
            eq(entryChangeRequests.eventId, eventId),
            eq(entryChangeRequests.status, 'pending'),
          ),
        )
        .groupBy(entryChangeRequests.entryId);
      return rows.map((row) => ({
        entryId: row.entryId,
        count: row.count,
        oldestAt: new Date(row.oldestAt).toISOString(),
      }));
    },
    async decide(ctx, changeId, decision, actor) {
      if (!ctx.permissions.has('entry:write')) throw new Error('Forbidden');
      if (!actor.trim()) throw new Error('Actor is required');
      return db.transaction(async (tx) => {
        const [reference] = await tx
          .select({ entryId: entryChangeRequests.entryId })
          .from(entryChangeRequests)
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              eq(entryChangeRequests.id, changeId),
            ),
          )
          .limit(1);
        if (!reference) return { result: 'not_found' as const };
        const locked = await lockChangeSource(
          tx,
          ctx.organizationId,
          reference.entryId,
        );
        if (!locked) return { result: 'not_found' as const };
        const [row] = await tx
          .select()
          .from(entryChangeRequests)
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              eq(entryChangeRequests.id, changeId),
            ),
          )
          .for('update')
          .limit(1);
        if (!row) return { result: 'not_found' as const };
        if (row.status !== 'pending')
          return { result: 'already_decided' as const };
        const key = row.fieldKey as ChangeRightKey;
        if (decision.accept) {
          if (
            !sameChangeValue(
              row.oldValue as ChangeValue,
              readChangeValue(key, locked.source),
            )
          )
            return { result: 'stale' as const };
          const clearing =
            row.newValue === null ||
            (typeof row.newValue === 'object' &&
              (row.newValue as { name?: unknown }).name === null);
          if (
            healthChangeKeys.includes(key) &&
            !clearing &&
            !(await hasHealthConsent(tx, ctx.organizationId, locked.groupId))
          )
            return { result: 'consent' as const };
          if (
            await changeWouldMergeParticipants(
              tx,
              ctx.organizationId,
              row.entryId,
              key,
              row.newValue as ChangeValue,
              locked.source,
            )
          )
            return { result: 'stale' as const };
          // The change goes through the same write path as the office's own edit, in this
          // transaction, so acceptance and the changed data stand or fall together.
          const target = patchForChange(key, row.newValue as ChangeValue);
          const detail = createEntryDetailRepository(tx as unknown as Database);
          const outcome =
            target.subject === 'driver'
              ? await detail.updateDriver(ctx, row.entryId, target.patch, actor)
              : await detail.updateVehicle(
                  ctx,
                  row.entryId,
                  target.patch,
                  actor,
                );
          if (outcome === 'not_found') return { result: 'not_found' as const };
          if (outcome === 'distinct_participants')
            return { result: 'stale' as const };
          if (outcome === 'person_shared')
            return { result: 'person_shared' as const };
        }
        const [decided] = await tx
          .update(entryChangeRequests)
          .set({
            status: decision.accept ? 'accepted' : 'rejected',
            decidedBy: actor,
            decidedAt: new Date(),
            decisionReason: decision.reason?.trim() || null,
          })
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              eq(entryChangeRequests.id, changeId),
              eq(entryChangeRequests.status, 'pending'),
            ),
          )
          .returning();
        if (!decided) return { result: 'already_decided' as const };
        await queueChangeDecisionMail(
          tx as never,
          ctx.organizationId,
          {
            id: decided.id,
            entryId: decided.entryId,
            fieldKey: key,
            oldValue: decided.oldValue as ChangeValue | null,
            newValue: decided.newValue as ChangeValue | null,
          },
          { accepted: decision.accept, reason: decided.decisionReason },
        );
        const names = await actorDisplayNames(tx, ctx.organizationId, [actor]);
        return {
          result: 'decided' as const,
          change: changeFromRow(decided, names.get(actor) ?? actor),
        };
      });
    },
  };
}
