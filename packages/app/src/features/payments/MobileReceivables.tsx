import { useCallback, useContext, useState } from 'react';
import {
  AppButton,
  AppStatusPill,
  BottomSheet,
  FilterChips,
  type FilterChip,
  Menu,
  MenuItem,
  MobileRow,
  MobileSearch,
} from '@nennbox/ui';
import { createPortal } from 'react-dom';
import {
  MobileShellContext,
  useMobileSearch,
} from '../shell/MobileShellContext.js';
import type { Receivable } from '@nennbox/contracts';
import { formatMoney } from '../../format.js';
import {
  ReceivableFilterFields,
  type ReceivableFilterState,
} from './ReceivableFilters.js';
import { dueShort, payerLabel, receivableTone } from './paymentsModel.js';

const scopeLabel = { open: 'Offene Posten', paid: 'Bezahlt', all: 'Alle' };

/** Phone search with the filter sheet; the same fields as the desktop toolbar. */
export function MobileReceivableFilters({
  value,
  methodOptions,
  total,
  onChange,
}: {
  value: ReceivableFilterState;
  methodOptions: ReadonlyArray<readonly [string, string]>;
  total: number | null;
  onChange: (patch: Partial<ReceivableFilterState>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  useMobileSearch(useCallback(() => setSearching(true), []));
  const methodText = methodOptions.find(([id]) => id === value.method)?.[1];
  const active: FilterChip[] = [];
  if (value.filter !== 'all')
    active.push({
      id: 'filter',
      label: value.filter === 'overdue' ? 'Überfällig' : 'Teilbezahlt',
      removeLabel: 'Filter entfernen: Überfällig oder Teilbezahlt',
      onRemove: () => onChange({ filter: 'all' }),
    });
  if (value.method)
    active.push({
      id: 'method',
      label: methodText ?? value.method,
      removeLabel: `Filter entfernen: ${methodText ?? value.method}`,
      onRemove: () => onChange({ method: '' }),
    });
  const count = active.length + (value.sort === 'due' ? 0 : 1);
  return (
    <>
      {searching && (
        <MobileSearch
          value={value.search}
          onChange={(search) => onChange({ search })}
          label="Suche"
          placeholder="Name, E-Mail, Verwendungszweck"
          clearLabel="Leeren"
          actions={
            <AppButton tone="ghost" onClick={() => setSearching(false)}>
              Fertig
            </AppButton>
          }
        />
      )}
      <FilterChips
        label="Anzeige und aktive Filter"
        chips={[
          {
            id: 'scope',
            label: `Filter: ${scopeLabel[value.scope]}${count ? ` (${count})` : ''}`,
            ariaLabel: count
              ? `Filter und Sortierung (${count} aktiv)`
              : 'Filter und Sortierung',
            onPress: () => setOpen(true),
            haspopup: true,
          },
          ...(value.search
            ? [
                {
                  id: 'search',
                  label: `Suche: ${value.search}`,
                  removeLabel: 'Suche entfernen',
                  onRemove: () => onChange({ search: '' }),
                },
              ]
            : []),
          ...active,
        ]}
      />
      <BottomSheet
        open={open}
        title="Filter und Sortierung"
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
        footer={
          <AppButton tone="primary" onClick={() => setOpen(false)}>
            {total === 1
              ? '1 Rechnung anzeigen'
              : `${total ?? 0} Rechnungen anzeigen`}
          </AppButton>
        }
      >
        <div className="nb-mobile-filter-fields">
          <ReceivableFilterFields
            value={value}
            methodOptions={methodOptions}
            onChange={onChange}
          />
        </div>
      </BottomSheet>
    </>
  );
}

/** Compact rows: payer, entries and status on the left, what is open and when on the right. */
export function MobileReceivableList({
  items,
  canWrite,
  selecting,
  selected,
  onToggle,
  onStartSelecting,
  onOpen,
  onBook,
}: {
  items: Receivable[];
  canWrite: boolean;
  selecting: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onStartSelecting: (id?: string) => void;
  onOpen: (id: string) => void;
  onBook?: ((id: string) => void) | undefined;
}) {
  const { headerSlot } = useContext(MobileShellContext);
  const menu =
    canWrite && !selecting ? (
      <Menu label="Aktionen für Offene Posten">
        <MenuItem onClick={() => onStartSelecting()}>Auswählen</MenuItem>
      </Menu>
    ) : null;
  return (
    <>
      {headerSlot ? createPortal(menu, headerSlot) : menu}
      <ul
        className="nb-mrows nb-mgroup nb-pay-group nb-pay-receivables"
        aria-label="Offene Posten"
      >
        {items.map((row) => {
          const selectable = canWrite && row.openCents > 0;
          const payer = payerLabel(row);
          return (
            <MobileRow
              key={row.invoiceId}
              title={payer}
              swipeMenu={false}
              detail={row.paymentReference}
              tone={receivableTone(row)}
              value={formatMoney(
                row.openCents > 0 ? row.openCents : row.totalCents,
                row.currency,
              )}
              valueNote={
                <AppStatusPill
                  status={receivableTone(row)}
                  data-overdue={
                    !!row.overdueDays && row.overdueDays > 0 ? '' : undefined
                  }
                >
                  {dueShort(row)}
                </AppStatusPill>
              }
              selecting={selecting}
              disabled={!selectable}
              checked={selected.has(row.invoiceId)}
              selectLabel={`${payer} auswählen`}
              swipeRight={
                selectable && onBook
                  ? {
                      label: 'Zahlung buchen',
                      onAction: () => onBook(row.invoiceId),
                    }
                  : undefined
              }
              onOpen={() => onOpen(row.invoiceId)}
              onToggle={() => onToggle(row.invoiceId)}
              {...(selectable
                ? { onLongPress: () => onStartSelecting(row.invoiceId) }
                : {})}
            />
          );
        })}
      </ul>
    </>
  );
}
