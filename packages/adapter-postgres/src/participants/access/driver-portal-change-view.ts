import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  changeRightKeys,
  healthChangeKeys,
  identityChangeKeys,
  readChangeValue,
  stepUpChangeKeys,
  type ChangeRightKey,
  type ChangeValue,
  type EntryChange,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from '../../database.js';
import {
  changeStateKeys,
  hasHealthConsent,
  loadChangeSource,
  loadEventChangePolicy,
} from '../../entry-change-context.js';
import {
  actorDisplayNames,
  changeFromRow,
} from '../../entry-change-requests.js';
import { entryChangeRequests } from '../../schema/entry-change.js';

/** What the portal shows and lets the participant change, resolved on the server for one registration. */
export async function loadPortalChangeView(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  groupId: string,
  entryIds: string[],
  /**
   * Health data and identifying personal data are sensitive (#291): without a
   * fresh confirmation (step-up) their values, rights and requests stay hidden
   * and the portal offers the step-up instead ("Anzeigen"). Only the names of
   * the masked identity fields are reported, never a value.
   */
  stepUpValid = false,
) {
  const policy = await loadEventChangePolicy(db, ctx.organizationId, eventId);
  const healthConsent = await hasHealthConsent(db, ctx.organizationId, groupId);
  const healthLocked = healthConsent && !stepUpValid;
  const askedFor = (key: ChangeRightKey) => {
    const stateKey = changeStateKeys[key as keyof typeof changeStateKeys];
    return !stateKey || policy.states[stateKey] !== 'hidden';
  };
  const visible = changeRightKeys.filter((key) => {
    if (healthChangeKeys.includes(key) && !healthConsent) return false;
    if (stepUpChangeKeys.includes(key) && !stepUpValid) return false;
    return askedFor(key);
  });
  const lockedFields = stepUpValid
    ? []
    : identityChangeKeys.filter((key) => askedFor(key));
  const values: Record<
    string,
    Partial<Record<ChangeRightKey, ChangeValue>>
  > = {};
  for (const entryId of entryIds) {
    const source = await loadChangeSource(db, ctx.organizationId, entryId);
    if (!source) continue;
    values[entryId] = Object.fromEntries(
      visible.map((key) => [key, readChangeValue(key, source)]),
    );
  }
  const rows = entryIds.length
    ? await db
        .select()
        .from(entryChangeRequests)
        .where(
          and(
            eq(entryChangeRequests.organizationId, ctx.organizationId),
            inArray(entryChangeRequests.entryId, entryIds),
            sql`(${entryChangeRequests.status} = 'pending' or (${entryChangeRequests.status} in ('accepted','rejected') and ${entryChangeRequests.decidedAt} > now() - interval '90 days'))`,
          ),
        )
        .orderBy(sql`${entryChangeRequests.requestedAt} desc`)
    : [];
  const names = await actorDisplayNames(
    db,
    ctx.organizationId,
    rows.flatMap((row) => (row.decidedBy ? [row.decidedBy] : [])),
  );
  const changes: EntryChange[] = rows
    .filter((row) => visible.includes(row.fieldKey as ChangeRightKey))
    .map((row) =>
      changeFromRow(
        row,
        row.decidedBy ? (names.get(row.decidedBy) ?? null) : null,
      ),
    );
  return {
    rights: Object.fromEntries(visible.map((key) => [key, policy.rights[key]])),
    healthConsent,
    healthLocked,
    stepUpLocked: !stepUpValid,
    lockedFields,
    values,
    changes,
  };
}
