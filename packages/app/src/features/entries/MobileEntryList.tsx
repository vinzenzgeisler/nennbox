import { useState } from 'react';
import './mobile.css';
import {
  AppButton,
  FilterChips,
  Icon,
  MenuItem,
  NumberPadSearch,
  Pagination,
  SelectModeBar,
} from '@nennbox/ui';
import { PrintDocuments } from '../print-documents/PrintDocuments.js';
import type { AdminEntryListProps } from './AdminEntryList.js';
import { AdminEntryListStatus } from './AdminEntryListStatus.js';
import { AdminMobileEntryRow } from './AdminMobileEntryRow.js';
import { MobileEntryLegend } from './MobileEntryLegend.js';
import { mobileEntryMissing } from './mobileEntryMissing.js';
import { activeEntryFilters } from './EntryFilterFields.js';
import { MobileFilterSheet, MobileStatusSheet } from './MobileEntrySheets.js';
import { EntryWarningsStatus } from './warnings/EntryWarnings.js';
import {
  warningsForEntry,
  type EntryWarning,
} from './warnings/entryWarnings.js';
import type { EntryWarningFilterState } from './warnings/EntryWarningFilter.js';
import type { EntryResponse as Entry } from '@nennbox/contracts';

const searchLabels = {
  search: 'Suche',
  placeholder: 'Name oder Startnummer',
  numberMode: 'Ziffernblock für Startnummern',
  textMode: 'Tastatur statt Ziffernblock',
  clear: 'Leeren',
  backspace: 'Letzte Ziffer löschen',
  done: 'Fertig',
};

/** Phone list: pinned search with number pad, status/filter sheets, selection on demand. */
export function MobileEntryList(
  props: AdminEntryListProps & {
    visibleItems: Entry[];
    warnings: EntryWarning[];
    warningsStatus: 'idle' | 'loading' | 'ready' | 'error';
    warningsRetry: () => void;
    warningFilter: EntryWarningFilterState;
    canWrite: boolean;
  },
) {
  const { draft, setDraft, selectedIds, setSelection, eventId, apiState } =
    props;
  const [numeric, setNumeric] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [sheet, setSheet] = useState<'status' | 'filter' | null>(null);
  const countAll = Object.values(props.counts).reduce((a, b) => a + b, 0);
  const select = (ids: string[], on: boolean) =>
    setSelection((current) => {
      const next = new Set(current.eventId === eventId ? current.ids : []);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return { eventId, ids: next };
    });
  const toggle = (id: string) => select([id], !selectedIds.has(id));
  const startSelecting = (id: string) => {
    setSelecting(true);
    select([id], true);
  };
  const finishSelecting = () => {
    setSelecting(false);
    props.clearSelection();
  };
  const filters = activeEntryFilters(draft, props.classes, props.warningFilter);
  const status = props.workflow?.statuses.find(
    (item) => (item.id ?? item.key) === draft.acceptanceStatus,
  );
  const resetFilters = () => {
    setDraft((value) => ({
      ...value,
      classId: '',
      paymentStatus: '',
      waiverReceived: '',
      missingDocuments: '',
    }));
    props.warningFilter.onChange('all');
  };
  if (!eventId) return null;
  const allVisible = props.visibleItems.map((entry) => entry.id);
  return (
    <div className="nb-mobile-entries">
      {selecting ? (
        <SelectModeBar
          label="Massenaktionen"
          summary={`${selectedIds.size} von ${props.total} ausgewählt`}
          doneLabel="Fertig"
          onDone={finishSelecting}
          selectAllLabel="Alle"
          allSelected={
            allVisible.length > 0 &&
            allVisible.every((id) => selectedIds.has(id))
          }
          onSelectAll={() =>
            select(allVisible, !allVisible.every((id) => selectedIds.has(id)))
          }
        >
          {props.canWrite && (
            <AppButton
              tone="primary"
              disabled={props.busy || props.eligibleSelectedItems.length === 0}
              onClick={() => void props.bulkAccept()}
            >
              Zulassen ({props.eligibleSelectedItems.length} von{' '}
              {selectedIds.size})
            </AppButton>
          )}
          <PrintDocuments
            key={eventId}
            presentation="button"
            eventId={eventId}
            filters={props.printFilters ?? draft}
            selectedIds={[...selectedIds]}
          />
        </SelectModeBar>
      ) : (
        <NumberPadSearch
          value={draft.search}
          onChange={(search) => setDraft((value) => ({ ...value, search }))}
          numeric={numeric}
          onNumericChange={setNumeric}
          labels={searchLabels}
          actions={
            <>
              <AppButton
                tone="ghost"
                className="nb-mobile-tool"
                aria-haspopup="dialog"
                aria-label={
                  filters.length
                    ? `Filter und Sortierung (${filters.length} aktiv)`
                    : 'Filter und Sortierung'
                }
                onClick={() => setSheet('filter')}
              >
                <Icon name="filter" />
                {filters.length > 0 && <span>{filters.length}</span>}
              </AppButton>
              <PrintDocuments
                key={eventId}
                presentation="menu"
                eventId={eventId}
                filters={props.printFilters ?? draft}
                selectedIds={[...selectedIds]}
                menuLead={
                  <MenuItem onClick={() => setSelecting(true)}>
                    <Icon name="check" />
                    Auswählen
                  </MenuItem>
                }
              />
            </>
          }
        />
      )}
      <FilterChips
        label="Status und aktive Filter"
        chips={[
          {
            id: 'status',
            label: `Status: ${status?.labels.de ?? 'Alle'} (${
              status ? (props.counts[draft.acceptanceStatus] ?? 0) : countAll
            })`,
            onPress: () => setSheet('status'),
            haspopup: true,
          },
          ...filters.map((filter) => ({
            ...filter,
            onRemove: () =>
              filter.id === 'warnings'
                ? props.warningFilter.onChange('all')
                : setDraft((value) => ({ ...value, [filter.id]: '' })),
          })),
        ]}
      />
      <AdminEntryListStatus
        apiState={apiState}
        total={props.total}
        workflowError={props.workflowError}
        onRetry={props.onRetry}
        onRetryWorkflow={props.onRetryWorkflow}
      />
      <EntryWarningsStatus
        status={props.warningsStatus}
        retry={props.warningsRetry}
      />
      {apiState === 'ready' &&
        props.visibleItems.some(
          (entry) =>
            mobileEntryMissing(
              entry,
              warningsForEntry(props.warnings, entry.id),
            ).length > 0,
        ) && <MobileEntryLegend />}
      {apiState === 'ready' && (
        <ul className="nb-mrows" aria-label="Nennungen">
          {props.visibleItems.map((entry) => (
            <AdminMobileEntryRow
              key={entry.id}
              entry={entry}
              warnings={warningsForEntry(props.warnings, entry.id)}
              opened={props.selected?.id === entry.id}
              classes={props.classes}
              workflow={props.workflow}
              selecting={selecting}
              checked={selectedIds.has(entry.id)}
              onToggle={toggle}
              onStartSelecting={startSelecting}
              openEntry={props.openEntry}
              openDetail={props.openDetail}
              onChangeStatus={props.onChangeStatus}
              onQuickAction={props.onQuickAction}
              canMessage={props.canMessage}
            />
          ))}
        </ul>
      )}
      {apiState === 'ready' && !props.visibleItems.length && (
        <p className="nb-mobile-empty">Keine Nennungen für diese Filter.</p>
      )}
      <Pagination
        page={props.page}
        pageCount={props.totalPages}
        previousLabel="Zurück"
        nextLabel="Weiter"
        pageLabel={(current, count) => `Seite ${current} von ${count}`}
        onPageChange={(next) => {
          if (apiState === 'loading') return;
          props.clearSelection();
          props.setPage(next);
        }}
      />
      <MobileStatusSheet
        open={sheet === 'status'}
        onClose={() => setSheet(null)}
        workflow={props.workflow}
        counts={props.counts}
        countAll={countAll}
        value={draft.acceptanceStatus}
        onChoose={(acceptanceStatus) =>
          setDraft((value) => ({ ...value, acceptanceStatus }))
        }
      />
      <MobileFilterSheet
        open={sheet === 'filter'}
        onClose={() => setSheet(null)}
        draft={draft}
        setDraft={setDraft}
        changeSort={props.changeSort}
        classes={props.classes}
        warningFilter={props.warningFilter}
        total={props.total}
        onReset={resetFilters}
      />
    </div>
  );
}
