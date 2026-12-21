import type { EntryResponse as Entry } from '@nennbox/contracts';

/** Detail reads omit batch-only summaries; a preview must not erase list data. */
export function mergeEntryListSelection(
  items: Entry[],
  selected: Entry | null,
): Entry[] {
  return items.map((item) => {
    if (item.id !== selected?.id) return item;
    const merged = { ...selected };
    if (item.pendingChangeSummary === undefined)
      delete merged.pendingChangeSummary;
    else merged.pendingChangeSummary = item.pendingChangeSummary;
    return merged;
  });
}
