import { driverPatchParticipantViolations } from './driver-patch-distinct.js';
import { lockWritableEvent } from './guards/event-write-guard.js';
import { and, eq } from 'drizzle-orm';
import {
  changeRightKeys,
  checkChange,
  healthChangeKeys,
  patchForChange,
  stepUpChangeKeys,
  readChangeValue,
  sameChangeValue,
  type ChangeRightKey,
  type ChangeValue,
  type FieldChangeResult,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  changeStateKeys,
  hasHealthConsent,
  lockChangeSource,
  loadEventChangePolicy,
} from './entry-change-context.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { entryChangeRequests } from './schema/entry-change.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';

const actor = 'driver-portal';
class SubmitAborted extends Error {
  constructor(readonly outcome: FieldChangeResult) {
    super('Submission rolled back');
  }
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
      try {
        return await db.transaction(async (tx) => {
          const txDb = tx as unknown as Database;
          const outcome = await (async (): Promise<FieldChangeResult> => {
            const policy = await loadEventChangePolicy(
              txDb,
              ctx.organizationId,
              entry.eventId,
            );
            const locked = await lockChangeSource(
              txDb,
              ctx.organizationId,
              entryId,
            );
            if (!locked) return { result: 'not_found' };
            const { source } = locked;
            const consent = await hasHealthConsent(
              txDb,
              ctx.organizationId,
              entry.groupId,
            );
            const refused: Array<{
              key: ChangeRightKey;
              reason: Parameters<typeof refusal>[0];
            }> = [];
            const refusal = (
              reason:
                | 'locked'
                | 'invalid'
                | 'hidden'
                | 'required'
                | 'shared'
                | 'consent'
                | 'step_up',
            ) => reason;
            const accepted: Array<{ key: ChangeRightKey; value: ChangeValue }> =
              [];
            const unchanged: ChangeRightKey[] = [];
            for (const key of changeRightKeys) {
              if (!(key in raw)) continue;
              // Sensitive fields need a fresh step-up for every touch (set, change,
              // clear), decided before anything else is looked at: neither
              // "unchanged" nor a validation answer may confirm a guessed value
              // to the holder of a forwarded link.
              if (stepUpChangeKeys.includes(key) && !entry.stepUpValid) {
                refused.push({ key, reason: refusal('step_up') });
                continue;
              }
              const stateKey =
                changeStateKeys[key as keyof typeof changeStateKeys];
              const checked = checkChange(key, raw[key], () =>
                stateKey ? policy.states[stateKey] : null,
              );
              if (!checked.ok) {
                refused.push({ key, reason: refusal(checked.reason) });
                continue;
              }
              if (
                sameChangeValue(checked.value, readChangeValue(key, source))
              ) {
                unchanged.push(key);
                continue;
              }
              // Clearing health data is always allowed: it is the participant's data.
              const clearing =
                checked.value === null ||
                (typeof checked.value === 'object' &&
                  checked.value.name === null);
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
            const proposal = Object.assign(
              {},
              ...accepted
                .map(({ key, value }) => patchForChange(key, value))
                .filter((target) => target.subject === 'driver')
                .map((target) => target.patch),
            );
            const violations = await driverPatchParticipantViolations(
              txDb,
              ctx.organizationId,
              locked.groupId,
              source,
              source,
              proposal,
            );
            if (violations.length)
              return {
                result: 'refused',
                violations,
                refused: accepted.map(({ key }) => ({
                  key,
                  reason: 'invalid' as const,
                })),
              };
            const writeCtx: RequestContext = {
              ...ctx,
              permissions: new Set(['entry:write']),
            };
            const detail = createEntryDetailRepository(txDb);
            const freeKeys = accepted.filter(
              ({ key, value }) =>
                policy.rights[key] === 'free' ||
                (healthChangeKeys.includes(key) &&
                  (value === null ||
                    (typeof value === 'object' && value?.name === null))),
            );
            const needsApproval = accepted.filter(
              (item) => !freeKeys.includes(item),
            );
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
              if (outcome === 'distinct_participants')
                return {
                  result: 'refused',
                  refused: freeKeys.map(({ key }) => ({
                    key,
                    reason: 'invalid' as const,
                  })),
                };
              if (outcome === 'person_shared')
                return {
                  result: 'refused',
                  refused: freeKeys
                    .filter(({ key }) =>
                      [
                        'firstName',
                        'lastName',
                        'dateOfBirth',
                        'country',
                      ].includes(key),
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
            for (const { key, value } of needsApproval) {
              await txDb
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
              await txDb.insert(entryChangeRequests).values({
                organizationId: ctx.organizationId,
                eventId: entry.eventId,
                entryId,
                fieldKey: key,
                oldValue: readChangeValue(key, source),
                newValue: value,
                requestedBy: actor,
              });
            }
            return {
              result: 'ok',
              applied: freeKeys.map(({ key }) => key),
              requested: needsApproval.map(({ key }) => key),
              unchanged,
            };
          })();
          if (outcome.result !== 'ok') throw new SubmitAborted(outcome);
          return outcome;
        });
      } catch (error) {
        if (error instanceof SubmitAborted) return error.outcome;
        throw error;
      }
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
      return db.transaction(async (tx) => {
        if (!(await lockWritableEvent(tx, ctx.organizationId, entry.eventId)))
          return false;
        const [row] = await tx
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
      });
    },
  };
}
