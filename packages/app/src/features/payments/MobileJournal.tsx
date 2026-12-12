import { useState } from 'react';
import {
  AppButton,
  AppValueRow,
  BottomSheet,
  FilterChips,
  MobileRow,
  type FilterChip,
} from '@nennbox/ui';
import type { JournalRow } from '@nennbox/contracts';
import { formatDay, formatMoney } from '../../format.js';
import {
  JournalFilterFields,
  type JournalFilterState,
} from './JournalFilters.js';
import { downloadFile, receiptPath } from './paymentsApi.js';
import { kindLabel, methodLabel } from './paymentsModel.js';

const kindText: Record<string, string> = {
  payment: 'Zahlungen',
  refund: 'Erstattungen',
  correction: 'Korrekturen',
};

/** Phone journal filters: one chip opens the sheet, active filters are removable chips. */
export function MobileJournalFilters({
  value,
  total,
  onChange,
  onExport,
}: {
  value: JournalFilterState;
  total: number | null;
  onChange: (patch: Partial<JournalFilterState>) => void;
  /** Present for admins only. */
  onExport?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const chips: FilterChip[] = [];
  if (value.from || value.to)
    chips.push({
      id: 'range',
      label: `${value.from ? formatDay(value.from) : '…'} – ${value.to ? formatDay(value.to) : '…'}`,
      removeLabel: 'Zeitraum entfernen',
      onRemove: () => onChange({ from: '', to: '' }),
    });
  if (value.method)
    chips.push({
      id: 'method',
      label:
        methodLabel[value.method as keyof typeof methodLabel] ?? value.method,
      removeLabel: 'Filter Zahlungsart entfernen',
      onRemove: () => onChange({ method: '' }),
    });
  if (value.kind)
    chips.push({
      id: 'kind',
      label: kindText[value.kind] ?? value.kind,
      removeLabel: 'Filter Art entfernen',
      onRemove: () => onChange({ kind: '' }),
    });
  return (
    <>
      <FilterChips
        label="Filter der Buchungen"
        chips={[
          {
            id: 'filter',
            label: chips.length ? `Filter (${chips.length})` : 'Filter',
            haspopup: true,
            onPress: () => setOpen(true),
          },
          ...chips,
        ]}
      />
      <BottomSheet
        open={open}
        title="Filter der Buchungen"
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
        footer={
          <div className="nb-sheet-actions">
            {onExport && (
              <AppButton tone="secondary" onClick={onExport}>
                CSV exportieren
              </AppButton>
            )}
            <AppButton tone="primary" onClick={() => setOpen(false)}>
              {total === 1
                ? '1 Buchung anzeigen'
                : `${total ?? 0} Buchungen anzeigen`}
            </AppButton>
          </div>
        }
      >
        <div className="nb-mobile-filter-fields">
          <JournalFilterFields value={value} onChange={onChange} />
        </div>
      </BottomSheet>
    </>
  );
}

/** Compact booking rows; a tap opens the booking with its receipt. */
export function MobileJournalList({ items }: { items: JournalRow[] }) {
  const [open, setOpen] = useState<JournalRow | null>(null);
  return (
    <>
      <ul className="nb-mrows nb-mgroup nb-pay-group" aria-label="Buchungen">
        {items.map((row) => (
          <MobileRow
            key={row.id}
            title={row.paymentReference}
            detail={`${formatDay(row.occurredAt)} · ${kindLabel[row.kind]} · ${methodLabel[row.method]}`}
            value={formatMoney(row.amountCents, row.currency)}
            valueNote={row.payerName}
            onOpen={() => setOpen(row)}
          />
        ))}
      </ul>
      <BottomSheet
        open={open !== null}
        title={open ? `Buchung ${open.paymentReference}` : 'Buchung'}
        closeLabel="Schließen"
        onClose={() => setOpen(null)}
        footer={
          open &&
          open.kind !== 'correction' && (
            <AppButton
              tone="primary"
              aria-label={`Beleg zu ${open.paymentReference} öffnen`}
              onClick={() =>
                void downloadFile(
                  receiptPath(open.id),
                  `beleg-${open.id}.pdf`,
                  true,
                )
              }
            >
              Beleg (PDF)
            </AppButton>
          )
        }
      >
        {open && (
          <div className="nb-app-stack">
            <AppValueRow label="Datum">
              {formatDay(open.occurredAt)}
            </AppValueRow>
            <AppValueRow label="Art">{kindLabel[open.kind]}</AppValueRow>
            <AppValueRow label="Zahlungsart">
              {methodLabel[open.method]}
            </AppValueRow>
            <AppValueRow label="Betrag">
              {formatMoney(open.amountCents, open.currency)}
            </AppValueRow>
            <AppValueRow label="Zahler">{open.payerName || '–'}</AppValueRow>
            {open.reason && (
              <AppValueRow label="Grund">{open.reason}</AppValueRow>
            )}
            <AppValueRow label="Erfasst von">{open.actor}</AppValueRow>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
