import type { EntryResponse as Entry } from '@nennbox/contracts';
import { isDeferredWaiver, waiverUntracked } from './waiverTracking.js';
/** Received paper wins; an untracked or deferred waiver is never "missing". */
function waiverState(
  entry: Entry,
  projected: 'done' | 'wait' | 'missing' | 'not_relevant',
) {
  if (entry.waiverReceived === true) return 'done' as const;
  if (waiverUntracked(entry)) return 'not_relevant' as const;
  if (projected === 'wait') return projected;
  return entry.waiverReceived === undefined ? projected : ('missing' as const);
}
export function completionStates(entry: Entry) {
  const dimensions = entry.statusProjection?.dimensions ?? [];
  const dimension = (key: string) => {
    const value = dimensions.find((item) => item.key === key);
    if (!value || value.meaning === 'not_relevant')
      return 'not_relevant' as const;
    if (value.meaning === 'done') return 'done' as const;
    if (isDeferredWaiver(value)) return 'wait' as const;
    return key === 'technical_inspection'
      ? ('wait' as const)
      : ('missing' as const);
  };
  const documents = entry.documentProjection;
  const docs =
    !documents || !documents.requiredCount
      ? ('not_relevant' as const)
      : documents.uploadedRequiredCount >= documents.requiredCount
        ? ('done' as const)
        : ('missing' as const);
  const states = [
    dimension('payment'),
    docs,
    dimension('technical_inspection'),
    waiverState(entry, dimension('waiver')),
  ];
  /** Mode `off`: the waiver is not part of the admission steps at all. */
  return waiverUntracked(entry) ? states.slice(0, 3) : states;
}
