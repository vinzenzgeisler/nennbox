import {
  legacyWaiverMode,
  isWaiverMode,
  waiverDueNow,
  type WaiverPolicy,
} from '@nennbox/core';

/** Per event: the waiver mode and whether an on-site waiver is due today (Berlin date). */
export function waiverPolicies(
  events: readonly { id: string; startsOn: string; waiverMode: string }[],
  now: Date = new Date(),
): Map<string, WaiverPolicy> {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
  }).format(now);
  return new Map(
    events.map((event) => {
      const mode = isWaiverMode(event.waiverMode)
        ? event.waiverMode
        : legacyWaiverMode;
      return [
        event.id,
        { mode, dueNow: waiverDueNow(mode, event.startsOn, today) },
      ];
    }),
  );
}

export const waiverPolicyFor = (
  policies: ReadonlyMap<string, WaiverPolicy>,
  eventId: string,
): { waiverPolicy?: WaiverPolicy } => {
  const waiverPolicy = policies.get(eventId);
  return waiverPolicy ? { waiverPolicy } : {};
};
