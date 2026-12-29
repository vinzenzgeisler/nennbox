import type { EntryStatusDimensionProjection } from './status-config.js';

/** How an event handles the driver waiver (paper receipt). */
export const waiverModes = ['on_site', 'advance', 'off'] as const;
export type WaiverMode = (typeof waiverModes)[number];

/** Default for new events. */
export const defaultWaiverMode: WaiverMode = 'on_site';
/** Behaviour from before the setting existed: projections without a policy, and existing events. */
export const legacyWaiverMode: WaiverMode = 'advance';

export interface WaiverPolicy {
  readonly mode: WaiverMode;
  /** True once the waiver counts as missing (event day reached) in `on_site` mode. */
  readonly dueNow: boolean;
}

export function isWaiverMode(value: unknown): value is WaiverMode {
  return (waiverModes as readonly unknown[]).includes(value);
}

/** `YYYY-MM-DD` comparison: on-site waivers become due on the first event day. */
export function waiverDueNow(
  mode: WaiverMode,
  startsOn: string,
  today: string,
): boolean {
  return mode === 'advance' || (mode === 'on_site' && today >= startsOn);
}

/**
 * Applies the event waiver mode to the projected waiver dimension.
 * `off`: not tracked (not relevant, no action). `on_site` before the event day:
 * still collectable but neither missing nor counted. A received waiver stays done.
 */
export function applyWaiverPolicy(
  dimension: EntryStatusDimensionProjection,
  policy: WaiverPolicy | undefined,
): { dimension: EntryStatusDimensionProjection; counted: boolean } {
  if (!policy || dimension.key !== 'waiver' || policy.mode === 'advance')
    return { dimension, counted: true };
  if (policy.mode === 'off')
    return {
      dimension: {
        ...dimension,
        meaning: 'not_relevant',
        required: false,
        nextAction: null,
      },
      counted: false,
    };
  if (dimension.meaning === 'missing' && !policy.dueNow)
    return {
      dimension: {
        ...dimension,
        meaning: 'in_progress',
        deferred: true,
        nextAction: null,
      },
      counted: false,
    };
  return { dimension, counted: true };
}

/** Waiver dimension projected with mode `off`: never listed as a document line. */
export function isUntrackedWaiver(
  dimension: Pick<EntryStatusDimensionProjection, 'meaning' | 'required'>,
): boolean {
  return dimension.meaning === 'not_relevant' && !dimension.required;
}
