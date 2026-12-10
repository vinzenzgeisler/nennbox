import type { Dispatch, SetStateAction } from 'react';
import { AppButton, BottomSheet, SheetOptions } from '@nennbox/ui';
import type { EntryQuery, WorkflowView } from './AdminEntriesModel.js';
import { EntryFilterFields, EntrySortField } from './EntryFilterFields.js';
import type { EntryWarningFilterState } from './warnings/EntryWarningFilter.js';
import { statusTone } from './statusTone.js';

/** Status chooser that replaces the tab strip on phones. */
export function MobileStatusSheet({
  open,
  onClose,
  workflow,
  counts,
  countAll,
  value,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  workflow: WorkflowView | null;
  counts: Record<string, number>;
  countAll: number;
  value: string;
  onChoose: (status: string) => void;
}) {
  return (
    <BottomSheet
      open={open}
      title="Status"
      closeLabel="Schließen"
      onClose={onClose}
    >
      <SheetOptions
        label="Nennungsstatus"
        value={value || 'all'}
        options={[
          { key: 'all', label: 'Alle', count: countAll },
          ...(workflow?.statuses ?? []).map((status) => ({
            key: status.id ?? status.key,
            label: status.labels.de,
            count: counts[status.id ?? status.key] ?? 0,
            tone: statusTone(status.category),
          })),
        ]}
        onChoose={(key) => {
          onChoose(key === 'all' ? '' : key);
          onClose();
        }}
      />
    </BottomSheet>
  );
}

/** Filters and sorting in one sheet; changes apply at once, "anzeigen" only closes. */
export function MobileFilterSheet({
  open,
  onClose,
  draft,
  setDraft,
  changeSort,
  classes,
  warningFilter,
  total,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  changeSort: (sort: string, direction?: string) => void;
  classes: Array<{ id: string; name: string }>;
  warningFilter: EntryWarningFilterState;
  total: number;
  onReset: () => void;
}) {
  return (
    <BottomSheet
      open={open}
      title="Filter und Sortierung"
      closeLabel="Schließen"
      onClose={onClose}
      footer={
        <>
          <AppButton tone="secondary" onClick={onReset}>
            Zurücksetzen
          </AppButton>
          <AppButton tone="primary" onClick={onClose}>
            {total === 1 ? '1 Nennung anzeigen' : `${total} Nennungen anzeigen`}
          </AppButton>
        </>
      }
    >
      <div className="nb-mobile-filter-fields">
        <EntryFilterFields
          draft={draft}
          setDraft={setDraft}
          classes={classes}
          warningFilter={warningFilter}
        />
        <EntrySortField draft={draft} changeSort={changeSort} />
      </div>
    </BottomSheet>
  );
}
