import { useCallback, useState } from 'react';
import {
  AppButton,
  AppCheckbox,
  AppEmptyState,
  AppNotice,
  AppTable,
  AppView,
  Pagination,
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
import { ReceivableDrawer } from './ReceivableDrawer.js';
import {
  dueText,
  entryLabel,
  groupMethodLabel,
  payerLabel,
  statusLabel,
} from './paymentsModel.js';
import './payments.css';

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
  const [filters, setFilters] = useState<ReceivableFilterState>({
    scope: 'open',
    filter: initialFilter ?? 'all',
    method: '',
    search: '',
    sort: 'due',
  });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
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
  const data = state.status === 'ready' ? state.data : null;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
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
    setSelected(new Set());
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
  return (
    <AppView>
      <ReceivableFilters
        value={filters}
        methodOptions={methodOptions}
        onChange={(patch) => {
          setFilters((current) => ({ ...current, ...patch }));
          setPage(1);
          setSelected(new Set());
        }}
      />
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
          description="Zu dieser Auswahl gibt es keine Rechnungen."
        />
      )}
      {data && data.items.length > 0 && (
        <>
          <p>
            {data.total} Rechnung(en), offen{' '}
            {formatMoney(data.summary.openCents)}
            {data.summary.overdueCount > 0 &&
              `, davon ${data.summary.overdueCount} überfällig`}
          </p>
          {canWrite && selected.size > 0 && (
            <div
              className="nb-pay-bulk"
              role="region"
              aria-label="Sammelaktion"
            >
              <strong>{selected.size} ausgewählt</strong>
              <AppButton
                disabled={busy}
                onClick={() =>
                  void runBulk({ action: 'remind', invoiceIds: [...selected] })
                }
              >
                Erinnerung senden
              </AppButton>
              <AppButton disabled={busy} onClick={() => setBulkBook(true)}>
                Als bezahlt buchen
              </AppButton>
              <AppButton tone="ghost" onClick={() => setSelected(new Set())}>
                Auswahl aufheben
              </AppButton>
            </div>
          )}
          <AppTable
            headers={[
              ...(canWrite ? ['Auswahl'] : []),
              'Zahler und Nennungen',
              'Verwendungszweck',
              'Betrag',
              'Offen',
              'Fällig',
              'Letzte Erinnerung',
            ]}
          >
            {data.items.map((row) => (
              <tr key={row.invoiceId}>
                {canWrite && (
                  <td>
                    <AppCheckbox
                      label={`${payerLabel(row)} auswählen`}
                      visuallyHiddenLabel
                      checked={selected.has(row.invoiceId)}
                      disabled={row.openCents <= 0}
                      onChange={() => toggle(row.invoiceId)}
                    />
                  </td>
                )}
                <td>
                  <AppButton
                    tone="ghost"
                    className="nb-pay-row-button"
                    aria-label={`Rechnung von ${payerLabel(row)} öffnen`}
                    onClick={() => setOpenInvoice(row.invoiceId)}
                  >
                    <strong>{payerLabel(row)}</strong>
                    <span className="nb-pay-sub">{entryLabel(row)}</span>
                  </AppButton>
                </td>
                <td>
                  {row.paymentReference}
                  <span className="nb-pay-sub">
                    {row.methods.length
                      ? [
                          ...new Set(
                            row.methods.map(
                              (m) =>
                                groupMethodLabel[
                                  m === 'manual' ? 'transfer' : m
                                ],
                            ),
                          ),
                        ].join(', ')
                      : statusLabel[row.status]}
                  </span>
                </td>
                <td className="nb-pay-money">
                  {formatMoney(row.totalCents, row.currency)}
                </td>
                <td className="nb-pay-money">
                  {formatMoney(row.openCents, row.currency)}
                </td>
                <td>{dueText(row)}</td>
                <td>
                  {row.lastReminder
                    ? `Stufe ${row.lastReminder.level}, ${new Date(row.lastReminder.createdAt).toLocaleDateString('de-DE')}`
                    : '–'}
                </td>
              </tr>
            ))}
          </AppTable>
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
          invoiceId={openInvoice}
          onClose={() => setOpenInvoice(null)}
          onChanged={reload}
        />
      )}
    </AppView>
  );
}
