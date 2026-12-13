import { EntryChangeApprovals } from './EntryChangeApprovals.js';
import { useCallback, useContext, useState } from 'react';
import './mobile.css';
import {
  AppButton,
  FilterChips,
  NumberPadSearch,
  Pagination,
  SelectModeBar,
} from '@nennbox/ui';
import {
  MobileShellContext,
  useMobileSearch,
} from '../shell/MobileShellContext.js';
import { PrintDocuments } from '../print-documents/PrintDocuments.js';
import { MobileEntryListMenu } from './MobileEntryListMenu.js';
import type { AdminEntryListProps } from './AdminEntryList.js';
import { AdminEntryListStatus } from './AdminEntryListStatus.js';
import { AdminMobileEntryRow } from './AdminMobileEntryRow.js';
import { activeEntryFilters, sortLabels } from './EntryFilterFields.js';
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
/**
 * Phone list (#316): search opens from the round button of the floating bar
 * (with the number pad), chips open the status and filter sheets, the list
 * menu beside the title holds select, message, print. No permanent main action.
 */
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
  const approvals = draft.pendingChanges === 'true';
  const [numeric, setNumeric] = useState(false);
  const [searching, setSearching] = useState(false);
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
  const startSelecting = (id: string) => {
    setSelecting(true);
    select([id], true);
  };
  const finishSelecting = () => {
    setSelecting(false);
    props.clearSelection();
  };
  useMobileSearch(useCallback(() => setSearching(true), []));
  const { headerSlot, navigate } = useContext(MobileShellContext);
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
      pendingChanges: '',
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
          {props.canWrite && props.eligibleSelectedItems.length > 0 && (
            <AppButton
              tone="primary"
              disabled={props.busy}
              onClick={() => void props.bulkAccept()}
            >
              Zulassen ({props.eligibleSelectedItems.length})
            </AppButton>
          )}
          {props.canWrite && (
            <AppButton
              tone={
                props.eligibleSelectedItems.length ? 'secondary' : 'primary'
              }
              disabled={!selectedIds.size}
              onClick={() => {
                navigate('messages');
                props.onMessage?.({ entryIds: [...selectedIds] });
              }}
            >
              Nachricht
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
        searching && (
          <NumberPadSearch
            value={draft.search}
            onChange={(search) => setDraft((value) => ({ ...value, search }))}
            numeric={numeric}
            onNumericChange={setNumeric}
            labels={searchLabels}
            autoFocus
            actions={
              <AppButton
                tone="ghost"
                className="nb-search-done"
                onClick={() => {
                  setSearching(false);
                  setNumeric(false);
                }}
              >
                Fertig
              </AppButton>
            }
          />
        )
      )}
      {headerSlot && !selecting && !approvals && (
        <MobileEntryListMenu
          slot={headerSlot}
          eventId={eventId}
          filters={props.printFilters ?? draft}
          selectedIds={[...selectedIds]}
          onSelect={() => setSelecting(true)}
          onWriteMessage={
            props.canWrite && allVisible.length
              ? () => {
                  navigate('messages');
                  props.onMessage?.({ entryIds: allVisible });
                }
              : undefined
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
          {
            id: 'sort',
            label: sortLabels[draft.sort] ?? 'Sortierung',
            ariaLabel: `Filter und Sortierung: ${sortLabels[draft.sort] ?? 'Sortierung'}`,
            onPress: () => setSheet('filter'),
            haspopup: true,
          },
          ...(draft.search
            ? [
                {
                  id: 'search',
                  label: `Suche: ${draft.search}`,
                  removeLabel: 'Suche entfernen',
                  onRemove: () =>
                    setDraft((value) => ({ ...value, search: '' })),
                },
              ]
            : []),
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
        (approvals ? (
          <EntryChangeApprovals
            items={props.visibleItems}
            busy={props.busy}
            onOpen={props.openDetail ?? props.openEntry}
          />
        ) : (
          <ul className="nb-mrows nb-mgroup" aria-label="Nennungen">
            {props.visibleItems.map((entry) => (
              <AdminMobileEntryRow
                key={entry.id}
                entry={entry}
                canWrite={props.canWrite}
                canMessage={props.canMessage}
                onChangeStatus={props.onChangeStatus}
                onQuickAction={props.onQuickAction}
                warnings={warningsForEntry(props.warnings, entry.id)}
                opened={props.selected?.id === entry.id}
                classes={props.classes}
                workflow={props.workflow}
                selecting={selecting}
                checked={selectedIds.has(entry.id)}
                onToggle={(id) => select([id], !selectedIds.has(id))}
                onStartSelecting={startSelecting}
                openEntry={props.openEntry}
                openDetail={props.openDetail}
              />
            ))}
          </ul>
        ))}
      {apiState === 'ready' && !approvals && !props.visibleItems.length && (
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
