import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from '../../database.js';
import { entries, registrationGroups } from '../../schema/entries.js';
import { driverPortalAuditEvents } from '../../schema/driver-portal.js';
import { PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES } from './participant-access-token.js';
import { failuresSinceReset } from './participant-challenge-lock.js';

/** A pause longer than this ends one window of wrong answers within a session. */
export const CHALLENGE_FAILURE_WINDOW_MS = 30 * 60_000;

/** Proof of the owner: wrong answers before and after it are different windows. */
const CONFIRM_ACTIONS = ['step-up-confirm', 'challenge-confirm'];

/** No person: the participant side of the portal, shown as "Teilnehmer". */
const PORTAL_ACTOR = 'driver-portal';

export interface ChallengeSummaryItem {
  id: string;
  label: 'portal_challenge_failed' | 'portal_challenge_locked';
  actor: string;
  occurredAt: Date;
  endedAt: Date;
  count: number;
  detail: string;
}

export interface ChallengeHistoryItem extends ChallengeSummaryItem {
  entryId: string;
}

export interface ChallengeAuditRow {
  id: string;
  sessionId: string | null;
  action: string;
  occurredAt: Date;
}

/**
 * One item per session and time window instead of one per attempt (#321).
 * Pure, so the grouping is testable without a database. Consecutive wrong
 * answers of one session belong together until a pause longer than the
 * window or a success of the owner; the lock is its own item at the moment it was set.
 */
export function summarizeChallengeFailures(
  rows: ChallengeAuditRow[],
): ChallengeSummaryItem[] {
  const items: Array<ChallengeSummaryItem & { last: number }> = [];
  const open = new Map<string, ChallengeSummaryItem & { last: number }>();
  for (const row of [...rows].sort(
    (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
  )) {
    const time = row.occurredAt.getTime();
    // A right answer or a redeemed mail code ends every open window of the group.
    if (CONFIRM_ACTIONS.includes(row.action)) {
      open.clear();
      continue;
    }
    if (row.action === 'challenge-lock') {
      items.push({
        id: row.id,
        label: 'portal_challenge_locked',
        actor: PORTAL_ACTOR,
        occurredAt: row.occurredAt,
        endedAt: row.occurredAt,
        count: PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES,
        detail: '',
        last: time,
      });
      continue;
    }
    const key = row.sessionId ?? '';
    const current = open.get(key);
    if (current && time - current.last <= CHALLENGE_FAILURE_WINDOW_MS) {
      current.count += 1;
      current.endedAt = row.occurredAt;
      current.last = time;
      continue;
    }
    const item = {
      id: row.id,
      label: 'portal_challenge_failed' as const,
      actor: PORTAL_ACTOR,
      occurredAt: row.occurredAt,
      endedAt: row.occurredAt,
      count: 1,
      detail: '',
      last: time,
    };
    open.set(key, item);
    items.push(item);
  }
  return items.map((item) => ({
    id: item.id,
    label: item.label,
    actor: item.actor,
    occurredAt: item.occurredAt,
    endedAt: item.endedAt,
    count: item.count,
    detail: item.detail,
  }));
}

/**
 * What the office sees of the participant's security question: summarised
 * wrong-answer windows and the lock, read from the existing portal audit
 * (`challenge-fail`, `challenge-lock`). The audit holds no answer, IP address
 * or device, so none can appear here. Scoped to the caller's organization and
 * to the registration groups (and events) of the given entries.
 */
export async function loadChallengeHistory(
  db: Pick<Database, 'select'>,
  ctx: RequestContext,
  entryIds: string[],
): Promise<{
  items: ChallengeHistoryItem[];
  lockedAtByGroup: Map<string, Date>;
}> {
  if (!entryIds.length) return { items: [], lockedAtByGroup: new Map() };
  const rows = await db
    .select({
      entryId: entries.id,
      groupId: entries.registrationGroupId,
      id: driverPortalAuditEvents.id,
      sessionId: driverPortalAuditEvents.sessionId,
      action: driverPortalAuditEvents.action,
      occurredAt: driverPortalAuditEvents.occurredAt,
    })
    .from(entries)
    .innerJoin(
      driverPortalAuditEvents,
      and(
        eq(driverPortalAuditEvents.organizationId, entries.organizationId),
        eq(driverPortalAuditEvents.eventId, entries.eventId),
        eq(
          driverPortalAuditEvents.registrationGroupId,
          entries.registrationGroupId,
        ),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        inArray(entries.id, entryIds),
        inArray(driverPortalAuditEvents.action, [
          'challenge-fail',
          'challenge-lock',
          ...CONFIRM_ACTIONS,
        ]),
      ),
    )
    .orderBy(asc(driverPortalAuditEvents.occurredAt));
  const groupIds = [...new Set(rows.map((row) => row.groupId))];
  const locks = groupIds.length
    ? await db
        .select({
          groupId: registrationGroups.id,
          failures: failuresSinceReset(
            ctx.organizationId,
            // Qualified: an unqualified column would bind to the subquery's own table.
            sql`"registration_group"."id"`,
          ),
          lockedAt: sql<string | null>`(
            select max(l.occurred_at) from driver_portal_audit_event l
            where l.organization_id = "registration_group"."organization_id"
              and l.registration_group_id = "registration_group"."id"
              and l.action = 'challenge-lock')`,
        })
        .from(registrationGroups)
        .where(
          and(
            eq(registrationGroups.organizationId, ctx.organizationId),
            inArray(registrationGroups.id, groupIds),
          ),
        )
    : [];
  const byGroup = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byGroup.get(row.groupId) ?? [];
    list.push(row);
    byGroup.set(row.groupId, list);
  }
  const items: ChallengeHistoryItem[] = [];
  for (const groupRows of byGroup.values()) {
    // The same audit row is seen once per entry of the group: summarise once.
    const summary = summarizeChallengeFailures(
      [...new Map(groupRows.map((row) => [row.id, row])).values()].map(
        (row) => ({
          id: row.id,
          sessionId: row.sessionId,
          action: row.action,
          occurredAt: new Date(row.occurredAt),
        }),
      ),
    );
    for (const entryId of new Set(groupRows.map((row) => row.entryId)))
      for (const item of summary) items.push({ entryId, ...item });
  }
  const lockedAtByGroup = new Map<string, Date>();
  for (const lock of locks)
    if (
      lock.lockedAt &&
      Number(lock.failures) >= PARTICIPANT_CHALLENGE_GROUP_MAX_FAILURES
    )
      lockedAtByGroup.set(lock.groupId, new Date(lock.lockedAt));
  return { items, lockedAtByGroup };
}
