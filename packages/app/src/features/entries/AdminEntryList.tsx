import { EntryListEmptyRow } from './EntryListEmpty.js';
import { EntryChangeApprovals } from './EntryChangeApprovals.js';
import { PrintDocuments } from '../print-documents/PrintDocuments.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { useState } from 'react';
import { MobileEntryList } from './MobileEntryList.js';
import { useEntryWarnings } from './warnings/useEntryWarnings.js';
import { warningsForEntry } from './warnings/entryWarnings.js';
import { EntryWarningsStatus } from './warnings/EntryWarnings.js';
import type { OnEntryQuickAction } from './entryQuickActions.js';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import {
  DataTable,
  Pagination,
  useCompactTouch,
  SelectionBar,
  TabList,
  TabPanel,
  WorkspaceSplit,
} from '@nennbox/ui';
import type {
  ApiState,
  EntryQuery,
  WorkflowView,
} from './AdminEntriesModel.js';
import { AdminEntryRow } from './AdminEntryRow.js';
import { AdminEntryFilters } from './AdminEntryFilters.js';
import { AdminEntryListStatus } from './AdminEntryListStatus.js';

import type { MessageSeed } from '../messages/messageSeed.js';

type Selection = { eventId: string; ids: Set<string> };
export type AdminEntryListProps = {
  onMessage?: ((seed: MessageSeed) => void) | undefined;
  printFilters?: EntryQuery;
  onQuickAction?: OnEntryQuickAction | undefined;
  canMessage?: boolean | undefined;
  preview?: ReactNode;
  mobilePreviewOpen?: boolean | undefined;
  eventId: string;
  apiState: ApiState;
  workflowError?: ApiState | null | undefined;
  onRetry?: (() => void | Promise<void>) | undefined;
  onRetryWorkflow?: (() => void) | undefined;
  draft: EntryQuery;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  changeSort: (sort: string, direction?: string) => void;
  classes: Array<{ id: string; name: string }>;
  workflow: WorkflowView | null;
  counts: Record<string, number>;
  total: number;
  items: Entry[];
  /** List revisions only: a preview selection must not invalidate advisory row data. */
  warningsRevision?: Entry[];
  selected: Entry | null;
  selectedIds: Set<string>;
  setSelection: Dispatch<SetStateAction<Selection>>;
  openEntry: (id: string) => Promise<void>;
  openDetail?: (id: string) => Promise<void>;
  onChangeStatus: (entry: Entry, status: string) => Promise<void>;
  eligibleSelectedItems: Entry[];
  busy: boolean;
  clearSelection: () => void;
  bulkAccept: () => Promise<void>;
  page: number;
  totalPages: number;
  setPage: Dispatch<SetStateAction<number>>;
};
export function AdminEntryList(props: AdminEntryListProps) {
  const canWrite = useSessionPermission('entry:write');
  const compact = useCompactTouch();
  const {
    preview,
    mobilePreviewOpen,
    eventId,
    apiState,
    draft,
    setDraft,
    changeSort,
    classes,
    workflow,
    counts,
    total,
    items,
    selected,
    selectedIds,
    setSelection,
    openEntry,
    openDetail,
    onChangeStatus,
    eligibleSelectedItems,
    busy,
    clearSelection,
    bulkAccept,
    page,
    totalPages,
    setPage,
  } = props;
  const warningState = useEntryWarnings(
    eventId,
    undefined,
    props.warningsRevision ?? items,
  );
  const [warningFilter, setWarningFilter] = useState('all');
  const warnedIds = new Set(
    warningState.warnings.map((warning) => warning.entryId),
  );
  const visibleItems =
    warningState.status !== 'ready'
      ? items
      : items.filter(
          (entry) =>
            warningFilter === 'all' ||
            (warningFilter === 'with'
              ? warnedIds.has(entry.id)
              : !warnedIds.has(entry.id)),
        );
  if (!eventId) return null;
  if (compact)
    return (
      <MobileEntryList
        {...props}
        visibleItems={visibleItems}
        warnings={warningState.warnings}
        warningsStatus={warningState.status}
        warningsRetry={warningState.retry}
        canWrite={canWrite}
        warningFilter={{
          value: warningFilter,
          onChange: setWarningFilter,
          disabled: warningState.status !== 'ready',
          count: items.filter((entry) => warnedIds.has(entry.id)).length,
        }}
      />
    );
  const countAll = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const table = (
    <DataTable
      headerCellClassNames={[
        'nb-entry-column-label',
        undefined,
        undefined,
        undefined,
        undefined,
        'nb-entry-column-label',
      ]}
      headers={[
        'Auswahl',
        'Nennung',
        'Klasse',
        'Status',
        'Vollständigkeit',
        'Aktionen',
      ]}
    >
      {apiState === 'ready' &&
        visibleItems.map((entry) => (
          <AdminEntryRow
            key={entry.id}
            entry={entry}
            warnings={warningsForEntry(warningState.warnings, entry.id)}
            eventId={eventId}
            selected={selected}
            selectedIds={selectedIds}
            setSelection={setSelection}
            classes={classes}
            workflow={workflow}
            openEntry={
              draft.pendingChanges === 'true'
                ? (openDetail ?? openEntry)
                : openEntry
            }
            openDetail={openDetail}
            onChangeStatus={onChangeStatus}
            onQuickAction={props.onQuickAction}
            canMessage={props.canMessage}
          />
        ))}
      {apiState === 'ready' && !visibleItems.length && (
        <EntryListEmptyRow
          pageOnly={warningFilter !== 'all' && items.length > 0}
          setDraft={setDraft}
          onReset={() => {
            setWarningFilter('all');
            setPage(1);
          }}
        />
      )}
    </DataTable>
  );
  const content = (
    <>
      <AdminEntryListStatus
        apiState={apiState}
        total={total}
        workflowError={props.workflowError}
        onRetry={props.onRetry}
        onRetryWorkflow={props.onRetryWorkflow}
      />
      <EntryWarningsStatus
        status={warningState.status}
        retry={warningState.retry}
      />
      {draft.pendingChanges === 'true' && apiState === 'ready' ? (
        <EntryChangeApprovals empty={!visibleItems.length}>
          {table}
        </EntryChangeApprovals>
      ) : (
        table
      )}
      <Pagination
        page={page}
        pageCount={totalPages}
        previousLabel="Zurück"
        nextLabel="Weiter"
        pageLabel={(current, count) => `Seite ${current} von ${count}`}
        onPageChange={(next) => {
          if (apiState === 'loading') return;
          clearSelection();
          setPage(next);
        }}
      />
    </>
  );
  const tabs = [
    { id: 'all', label: 'Alle', count: countAll },
    { id: 'changes:pending', label: 'Änderungswünsche' },
    ...(workflow?.statuses ?? []).map((status) => ({
      id: status.id ?? status.key,
      label: status.labels.de,
      count: counts[status.id ?? status.key] ?? 0,
    })),
  ];
  const selectedTab =
    draft.pendingChanges === 'true'
      ? 'changes:pending'
      : draft.acceptanceStatus || 'all';
  return (
    <WorkspaceSplit
      previewLabel="Nennungsvorschau"
      preview={preview}
      mobilePreviewOpen={mobilePreviewOpen}
      filters={
        <AdminEntryFilters
          draft={draft}
          setDraft={setDraft}
          changeSort={changeSort}
          classes={classes}
          printAction={
            draft.pendingChanges !== 'true' ? (
              <PrintDocuments
                key={eventId}
                eventId={eventId}
                filters={props.printFilters ?? draft}
                selectedIds={[...selectedIds]}
              />
            ) : null
          }
          warningFilter={{
            value: warningFilter,
            onChange: setWarningFilter,
            disabled: warningState.status !== 'ready',
            count: items.filter((entry) => warnedIds.has(entry.id)).length,
          }}
          tabs={
            <TabList
              tabs={tabs}
              selected={selectedTab}
              label="Nennungsstatus"
              onChange={(id) =>
                setDraft((value) => ({
                  ...value,
                  acceptanceStatus: ['all', 'changes:pending'].includes(id)
                    ? ''
                    : id,
                  pendingChanges: id === 'changes:pending' ? 'true' : '',
                }))
              }
            />
          }
        />
      }
    >
      <TabPanel
        id={tabs.some((tab) => tab.id === selectedTab) ? selectedTab : 'all'}
      >
        {content}
      </TabPanel>
      {canWrite && selectedIds.size > 0 && (
        <SelectionBar
          label="Massenaktionen"
          summary={`${selectedIds.size} von ${total} ausgewählt`}
          clearLabel="Auswahl aufheben"
          onClear={clearSelection}
          actionLabel={`Zulassen (${eligibleSelectedItems.length} von ${selectedIds.size})`}
          actionDisabled={busy || eligibleSelectedItems.length === 0}
          onAction={() => void bulkAccept()}
        />
      )}
    </WorkspaceSplit>
  );
}
