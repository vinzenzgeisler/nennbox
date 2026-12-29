import { useCallback, useState } from 'react';
import {
  AppButton,
  AppEmptyState,
  AppNotice,
  AppView,
  Pagination,
  SelectModeBar,
  useCompactTouch,
} from '@nennbox/ui';
import { formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { BookPaymentDialog, type BookInput } from './BookPaymentDialog.js';
import { paymentsApi, type ReceivableParams } from './paymentsApi.js';
import {
  ReceivableFilters,
  type ReceivableFilterState,
} from './ReceivableFilters.js';
import { MobileRemindAction } from './MobileRemindAction.js';
import { ReceivableDrawer } from './ReceivableDrawer.js';
import {
  MobileReceivableFilters,
  MobileReceivableList,
} from './MobileReceivables.js';
import { ReceivableTable } from './ReceivableTable.js';
import './payments.css';
import './payments-mobile.css';

const PAGE = 25;

/** The work list of the treasurer: one row per invoice with what is still to collect. */
export function PaymentsReceivables({
  eventId,
  initialFilter,
}: {
  eventId: string;
  initialFilter?: 'overdue' | undefined;
}) {
  const canWrite = useSessionPermission('payment:write');
  const compact = useCompactTouch();
  const [selecting, setSelecting] = useState(false);
  const [filters, setFilters] = useState<ReceivableFilterState>({
    scope: 'open',
    filter: initialFilter ?? 'all',
    method: '',
    search: '',
    sort: 'due',
  });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openInvoice, setOpenInvoice] = useState<{
    id: string;
    book: boolean;
  } | null>(null);
  const [bulkBook, setBulkBook] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>();
  const params: ReceivableParams = {
    scope: filters.scope,
    filter: filters.filter === 'all' ? undefined : filters.filter,
    method: filters.method || undefined,
    search: filters.search.trim() || undefined,
    sort: filters.sort,
    limit: PAGE,
    offset: (page - 1) * PAGE,
  };
  const key = JSON.stringify(params);
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.receivables(eventId, params, signal),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventId, key],
  );
  const { state, reload } = useRemoteResource(load);
  const data =
    state.status === 'ready' || state.status === 'error'
      ? (state.data ?? null)
      : null;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const startSelecting = (id?: string) => {
    setSelecting(true);
    setSelected(new Set(id ? [id] : []));
  };
  const finishSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const runBulk = async (body: Parameters<typeof paymentsApi.bulk>[1]) => {
    setBusy(true);
    const outcome = await paymentsApi.bulk(eventId, body);
    setBusy(false);
    setBulkBook(false);
    if (!outcome.ok) return setNotice(outcome.message);
    const count = (what: string) =>
      outcome.results.filter((result) => result.outcome === what).length;
    setNotice(
      `${count('done')} erledigt, ${count('skipped')} übersprungen, ${count('failed')} fehlgeschlagen.`,
    );
    finishSelecting();
    reload();
  };
  const pageCount = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const methodOptions: Array<readonly [string, string]> = data
    ? [
        ...(data.activeMethods.transfer
          ? [['transfer', 'Überweisung'] as const]
          : []),
        ...(data.activeMethods.online ? [['online', 'Online'] as const] : []),
        ...(data.activeMethods.onsite ? [['onsite', 'Vor Ort'] as const] : []),
        ['none', 'Noch nichts gezahlt'] as const,
      ]
    : [];
  const selectable = (data?.items ?? [])
    .filter((row) => row.openCents > 0)
    .map((row) => row.invoiceId);
  const allSelected =
    selectable.length > 0 && selectable.every((id) => selected.has(id));
  const bulkButtons = (
    <>
      <AppButton
        disabled={busy || selected.size === 0}
        onClick={() =>
          void runBulk({ action: 'remind', invoiceIds: [...selected] })
        }
      >
        Erinnerung senden
      </AppButton>
      <AppButton
        disabled={busy || selected.size === 0}
        onClick={() => setBulkBook(true)}
      >
        Als bezahlt buchen
      </AppButton>
    </>
  );
  const changeFilters = (patch: Partial<ReceivableFilterState>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
    setSelected(new Set());
  };
  return (
    <AppView className={compact ? 'nb-mobile-area' : undefined}>
      {compact && data && (
        <p className="nb-pay-summary">
          {data.total} Rechnungen · {formatMoney(data.summary.openCents)} offen
        </p>
      )}
      {compact ? (
        selecting ? (
          <SelectModeBar
            label="Sammelaktion"
            summary={`${selected.size} ausgewählt`}
            doneLabel="Fertig"
            onDone={finishSelecting}
            selectAllLabel="Alle"
            allSelected={allSelected}
            onSelectAll={() =>
              setSelected(allSelected ? new Set() : new Set(selectable))
            }
          >
            {bulkButtons}
          </SelectModeBar>
        ) : (
          <MobileReceivableFilters
            value={filters}
            methodOptions={methodOptions}
            total={data?.total ?? null}
            onChange={changeFilters}
          />
        )
      ) : (
        <ReceivableFilters
          value={filters}
          methodOptions={methodOptions}
          onChange={changeFilters}
        />
      )}
      {notice && <AppNotice tone="info">{notice}</AppNotice>}
      {state.status === 'loading' && (
        <LoadingNotice subject="Die offenen Posten" />
      )}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die offenen Posten"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {data && data.items.length === 0 && (
        <AppEmptyState
          title="Keine Posten"
          description="Offene Beträge erscheinen nach der ersten Zahlungsaufforderung. Prüfe bei Bedarf deine Filter."
          action={
            <AppButton
              tone="secondary"
              onClick={() =>
                changeFilters({
                  filter: 'all',
                  scope: 'all',
                  search: '',
                  method: '',
                })
              }
            >
              Alle Posten ansehen
            </AppButton>
          }
        />
      )}
      {data && data.items.length > 0 && (
        <>
          {!compact && (
            <p>
              {data.total} Rechnung(en), offen{' '}
              {formatMoney(data.summary.openCents)}
              {data.summary.overdueCount > 0 &&
                `, davon ${data.summary.overdueCount} überfällig`}
            </p>
          )}
          {!compact && canWrite && selected.size > 0 && (
            <div
              className="nb-pay-bulk"
              role="region"
              aria-label="Sammelaktion"
            >
              <strong>{selected.size} ausgewählt</strong>
              {bulkButtons}
              <AppButton tone="ghost" onClick={() => setSelected(new Set())}>
                Auswahl aufheben
              </AppButton>
            </div>
          )}
          {compact ? (
            <MobileReceivableList
              items={data.items}
              canWrite={canWrite}
              selecting={selecting}
              selected={selected}
              onToggle={toggle}
              onStartSelecting={startSelecting}
              onOpen={(id) => setOpenInvoice({ id, book: false })}
              onBook={(id) => setOpenInvoice({ id, book: true })}
            />
          ) : (
            <ReceivableTable
              items={data.items}
              canWrite={canWrite}
              selected={selected}
              onToggle={toggle}
              onOpen={(id) => setOpenInvoice({ id, book: false })}
            />
          )}
          <Pagination
            page={page}
            pageCount={pageCount}
            previousLabel="Zurück"
            nextLabel="Weiter"
            pageLabel={(current, count) => `Seite ${current} von ${count}`}
            onPageChange={setPage}
          />
        </>
      )}
      {compact &&
        canWrite &&
        !selecting &&
        filters.filter === 'overdue' &&
        filters.scope === 'open' &&
        selectable.length > 0 && (
          <MobileRemindAction
            count={selectable.length}
            busy={busy}
            onConfirm={() =>
              void runBulk({ action: 'remind', invoiceIds: selectable })
            }
          />
        )}
      {data && (
        <BookPaymentDialog
          open={bulkBook}
          title={`${selected.size} Rechnung(en) als bezahlt buchen`}
          openCents={0}
          fixedAmount
          methods={data.activeMethods}
          busy={busy}
          onClose={() => setBulkBook(false)}
          onConfirm={(input: BookInput) =>
            void runBulk({
              action: 'book',
              invoiceIds: [...selected],
              method: input.method,
              reason: input.reason,
            })
          }
        />
      )}
      {openInvoice && (
        <ReceivableDrawer
          invoiceId={openInvoice.id}
          initialBook={openInvoice.book}
          onClose={() => setOpenInvoice(null)}
          onChanged={reload}
        />
      )}
    </AppView>
  );
}
