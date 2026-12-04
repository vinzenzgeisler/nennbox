import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  changeRightKeys,
  checkChange,
  healthChangeKeys,
  patchForChange,
  readChangeValue,
  sameChangeValue,
  type ChangeRightKey,
  type ChangeValue,
  type EntryChange,
  type FieldChangeResult,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  loadChangeSource,
  loadEventChangePolicy,
} from './entry-change-context.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { actorDisplayNames, changeFromRow } from './entry-change-requests.js';
import { entryChangeRequests } from './schema/entry-change.js';
import { entries, registrationGroups } from './schema/entries.js';
import { entryDataAuditEvents } from './schema/entry-audit.js';
import { consentEvidence } from './schema/forms.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';

const actor = 'driver-portal';
const registrationState = {
  dateOfBirth: 'dateOfBirth',
  country: 'country',
  phone: 'phone',
  street: 'street',
  postalCode: 'postalCode',
  city: 'city',
  emergencyContact: 'emergencyContact',
  licenseNumber: 'licenseNumber',
  bloodGroup: 'bloodGroup',
  displacement: 'displacement',
  cylinders: 'cylinders',
  transponderNumber: 'transponderNumber',
  vehiclePassNumber: 'vehiclePassNumber',
  owner: 'owner',
  history: 'history',
} as const;

const hasHealthConsent = async (
  db: Pick<Database, 'select'>,
  organizationId: string,
  groupId: string,
) => {
  const [row] = await db
    .select({ id: consentEvidence.id })
    .from(consentEvidence)
    .where(
      and(
        eq(consentEvidence.organizationId, organizationId),
        eq(consentEvidence.registrationGroupId, groupId),
        eq(consentEvidence.textKey, 'health'),
      ),
    )
    .limit(1);
  return Boolean(row);
};

/** What the portal shows and lets the participant change, resolved on the server for one registration. */
export async function loadPortalChangeView(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  groupId: string,
  entryIds: string[],
) {
  const policy = await loadEventChangePolicy(db, ctx.organizationId, eventId);
  const healthConsent = await hasHealthConsent(db, ctx.organizationId, groupId);
  const visible = changeRightKeys.filter((key) => {
    if (healthChangeKeys.includes(key) && !healthConsent) return false;
    const stateKey = registrationState[key as keyof typeof registrationState];
    return !stateKey || policy.states[stateKey] !== 'hidden';
  });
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
    values,
    changes,
  };
}

export function createDriverPortalChanges(
  db: Database,
  ownsEntry: ReturnType<typeof createDriverPortalAccess>['ownsEntry'],
) {
  return {
    /**
     * Applies what the participant may change at once, files what needs the office's approval
     * and refuses the rest. All or nothing: one field that cannot be changed refuses the request.
     */
    async submitChanges(
      ctx: RequestContext,
      token: string,
      entryId: string,
      raw: Partial<Record<ChangeRightKey, unknown>>,
    ): Promise<FieldChangeResult> {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry || entry.statusCategory === 'withdrawn')
        return { result: 'not_found' };
      const policy = await loadEventChangePolicy(
        db,
        ctx.organizationId,
        entry.eventId,
      );
      const source = await loadChangeSource(db, ctx.organizationId, entryId);
      if (!source) return { result: 'not_found' };
      const consent = await hasHealthConsent(
        db,
        ctx.organizationId,
        entry.groupId,
      );
      const refused: Array<{
        key: ChangeRightKey;
        reason: Parameters<typeof refusal>[0];
      }> = [];
      const refusal = (
        reason:
          'locked' | 'invalid' | 'hidden' | 'required' | 'shared' | 'consent',
      ) => reason;
      const accepted: Array<{ key: ChangeRightKey; value: ChangeValue }> = [];
      const unchanged: ChangeRightKey[] = [];
      for (const key of changeRightKeys) {
        if (!(key in raw)) continue;
        const stateKey =
          registrationState[key as keyof typeof registrationState];
        const checked = checkChange(key, raw[key], () =>
          stateKey ? policy.states[stateKey] : null,
        );
        if (!checked.ok) {
          refused.push({ key, reason: refusal(checked.reason) });
          continue;
        }
        if (sameChangeValue(checked.value, readChangeValue(key, source))) {
          unchanged.push(key);
          continue;
        }
        // Clearing health data is always allowed: it is the participant's data.
        const clearing =
          checked.value === null ||
          (typeof checked.value === 'object' && checked.value.name === null);
        if (healthChangeKeys.includes(key) && clearing) {
          accepted.push({ key, value: checked.value });
          continue;
        }
        if (policy.rights[key] === 'locked') {
          refused.push({ key, reason: refusal('locked') });
          continue;
        }
        if (healthChangeKeys.includes(key) && !consent) {
          refused.push({ key, reason: refusal('consent') });
          continue;
        }
        accepted.push({ key, value: checked.value });
      }
      if (refused.length) return { result: 'refused', refused };
      const writeCtx: RequestContext = {
        ...ctx,
        permissions: new Set(['entry:write']),
      };
      const detail = createEntryDetailRepository(db);
      const freeKeys = accepted.filter(
        ({ key, value }) =>
          policy.rights[key] === 'free' ||
          (healthChangeKeys.includes(key) &&
            (value === null ||
              (typeof value === 'object' && value?.name === null))),
      );
      const needsApproval = accepted.filter((item) => !freeKeys.includes(item));
      const driverPatch: Record<string, unknown> = {};
      const vehiclePatch: Record<string, unknown> = {};
      for (const { key, value } of freeKeys) {
        const target = patchForChange(key, value);
        Object.assign(
          target.subject === 'driver' ? driverPatch : vehiclePatch,
          target.patch,
        );
      }
      if (Object.keys(driverPatch).length) {
        const outcome = await detail.updateDriver(
          writeCtx,
          entryId,
          driverPatch,
          actor,
        );
        if (outcome === 'not_found') return { result: 'not_found' };
        if (outcome === 'person_shared')
          return {
            result: 'refused',
            refused: freeKeys
              .filter(({ key }) =>
                ['firstName', 'lastName', 'dateOfBirth', 'country'].includes(
                  key,
                ),
              )
              .map(({ key }) => ({ key, reason: 'shared' as const })),
          };
      }
      if (Object.keys(vehiclePatch).length)
        if (
          (await detail.updateVehicle(
            writeCtx,
            entryId,
            vehiclePatch,
            actor,
          )) === 'not_found'
        )
          return { result: 'not_found' };
      if (needsApproval.length)
        await db.transaction(async (tx) => {
          for (const { key, value } of needsApproval) {
            await tx
              .update(entryChangeRequests)
              .set({
                status: 'withdrawn',
                decidedBy: actor,
                decidedAt: new Date(),
              })
              .where(
                and(
                  eq(entryChangeRequests.organizationId, ctx.organizationId),
                  eq(entryChangeRequests.entryId, entryId),
                  eq(entryChangeRequests.fieldKey, key),
                  eq(entryChangeRequests.status, 'pending'),
                ),
              );
            await tx.insert(entryChangeRequests).values({
              organizationId: ctx.organizationId,
              eventId: entry.eventId,
              entryId,
              fieldKey: key,
              oldValue: readChangeValue(key, source),
              newValue: value,
              requestedBy: actor,
            });
          }
        });
      return {
        result: 'ok',
        applied: freeKeys.map(({ key }) => key),
        requested: needsApproval.map(({ key }) => key),
        unchanged,
      };
    },
    /** The participant takes back a request that is still waiting. */
    async withdrawChange(
      ctx: RequestContext,
      token: string,
      entryId: string,
      changeId: string,
    ) {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry) return false;
      const [row] = await db
        .update(entryChangeRequests)
        .set({ status: 'withdrawn', decidedBy: actor, decidedAt: new Date() })
        .where(
          and(
            eq(entryChangeRequests.organizationId, ctx.organizationId),
            eq(entryChangeRequests.entryId, entryId),
            eq(entryChangeRequests.id, changeId),
            eq(entryChangeRequests.status, 'pending'),
          ),
        )
        .returning({ id: entryChangeRequests.id });
      return Boolean(row);
    },
    /**
     * Deletes the health data of the registration (blood group, emergency contact) and every
     * trace of its values in the data history and in open change requests.
     */
    async deleteHealthData(
      ctx: RequestContext,
      token: string,
      entryId: string,
    ) {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry) return false;
      await db.transaction(async (tx) => {
        const [group] = await tx
          .select()
          .from(registrationGroups)
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, entry.groupId),
            ),
          )
          .for('update')
          .limit(1);
        if (!group) return;
        const mates = await tx
          .select({ id: entries.id })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.registrationGroupId, entry.groupId),
              isNull(entries.deletedAt),
            ),
          );
        const ids = mates.map((mate) => mate.id);
        const had: Record<string, { from: string; to: null }> = {};
        if (group.bloodGroup) had.bloodGroup = { from: '[gelöscht]', to: null };
        if (group.emergencyContactName)
          had.emergencyContactName = { from: '[gelöscht]', to: null };
        if (group.emergencyContactPhone)
          had.emergencyContactPhone = { from: '[gelöscht]', to: null };
        await tx
          .update(registrationGroups)
          .set({
            bloodGroup: null,
            emergencyContactName: null,
            emergencyContactPhone: null,
          })
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, entry.groupId),
            ),
          );
        await tx.execute(
          sql`update entry_data_audit_event set changes = changes - 'bloodGroup' - 'emergencyContactName' - 'emergencyContactPhone' where organization_id = ${ctx.organizationId} and entry_id in (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
        await tx
          .update(entryChangeRequests)
          .set({
            oldValue: null,
            newValue: null,
            status: sql`case when ${entryChangeRequests.status} = 'pending' then 'withdrawn' else ${entryChangeRequests.status} end`,
            decidedBy: sql`case when ${entryChangeRequests.status} = 'pending' then ${actor} else ${entryChangeRequests.decidedBy} end`,
            decidedAt: sql`case when ${entryChangeRequests.status} = 'pending' then now() else ${entryChangeRequests.decidedAt} end`,
          })
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              inArray(entryChangeRequests.entryId, ids),
              inArray(entryChangeRequests.fieldKey, [...healthChangeKeys]),
            ),
          );
        if (Object.keys(had).length)
          await tx.insert(entryDataAuditEvents).values(
            ids.map((id) => ({
              organizationId: ctx.organizationId,
              entryId: id,
              subject: 'driver',
              changes: had,
              actor,
            })),
          );
      });
      return true;
    },
  };
}
