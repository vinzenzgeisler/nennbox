import type { EntryResponse as Entry } from '@nennbox/contracts';

type Dimension = NonNullable<Entry['statusProjection']>['dimensions'][number];

/** Event mode `off`: the server projects the waiver as not relevant and not required. */
export const isUntrackedWaiver = (item: Dimension): boolean =>
  item.key === 'waiver' &&
  item.meaning === 'not_relevant' &&
  item.required === false;

/** Event mode `on_site` before the event day: collectable, but neither missing nor counted. */
export const isDeferredWaiver = (item: Dimension): boolean =>
  item.key === 'waiver' && item.deferred === true;

/** Open requirement that blocks a clean acceptance. */
export const isOpenRequirement = (item: Dimension): boolean =>
  item.required &&
  !isDeferredWaiver(item) &&
  item.meaning !== 'done' &&
  item.meaning !== 'not_relevant';

export const waiverUntracked = (entry: Entry): boolean =>
  (entry.statusProjection?.dimensions ?? []).some(isUntrackedWaiver);
