import { SelectionBar } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { useWaiverSelection } from './ListWaiverReceipts.js';

/** Bulk actions of the desktop list: admit (entry:write) and record waivers (entry:inspect). */
export function EntryBulkBar({
  canWrite,
  items,
  total,
  selectableCount,
  allSelected,
  selectAll,
  selectedIds,
  clearSelection,
  eligibleCount,
  busy,
  bulkAccept,
}: {
  canWrite: boolean;
  items: readonly Entry[];
  total: number;
  /** Rows the list shows now: the scope of "select all". */
  selectableCount: number;
  allSelected: boolean;
  selectAll: () => void;
  selectedIds: ReadonlySet<string>;
  clearSelection: () => void;
  eligibleCount: number;
  busy: boolean;
  bulkAccept: () => Promise<void>;
}) {
  const waiver = useWaiverSelection(items, selectedIds, clearSelection);
  if ((!canWrite && !waiver.available) || selectedIds.size === 0) return null;
  return (
    <SelectionBar
      label="Massenaktionen"
      summary={`${selectedIds.size} von ${total} ausgewählt`}
      clearLabel="Auswahl aufheben"
      onClear={clearSelection}
      actionLabel={
        canWrite
          ? `Zulassen (${eligibleCount} von ${selectedIds.size})`
          : undefined
      }
      actionDisabled={busy || eligibleCount === 0}
      onAction={() => void bulkAccept()}
      extraActions={[
        ...(waiver.available
          ? [
              {
                label: waiver.label,
                disabled: waiver.disabled,
                onClick: () => void waiver.run(),
              },
            ]
          : []),
        // Only the loaded page can be selected: say so instead of promising all of `total`.
        ...(allSelected
          ? []
          : [
              {
                label:
                  selectableCount < total
                    ? `Alle ${selectableCount} geladenen auswählen`
                    : `Alle ${selectableCount} auswählen`,
                onClick: selectAll,
              },
            ]),
      ]}
    />
  );
}
