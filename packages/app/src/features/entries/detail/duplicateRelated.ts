import type { EntryResponse } from '@nennbox/contracts';
import type { EntryWarning } from '../warnings/entryWarnings.js';
export function duplicateRelated(
  entry: EntryResponse,
  warnings: readonly EntryWarning[],
) {
  const hints =
    entry.statusProjection?.hints?.find((hint) => hint.key === 'double_starter')
      ?.relatedEntries ?? [];
  const advisory = warnings
    .filter((w) => w.ruleId === 'duplicatePerson')
    .flatMap((w) =>
      (w.relatedEntries ?? []).map((item) => ({
        entryId: item.id,
        startNumber: item.startNumber,
      })),
    );
  return [
    ...new Map(
      [...hints, ...advisory].map((item) => [item.entryId, item]),
    ).values(),
  ];
}
