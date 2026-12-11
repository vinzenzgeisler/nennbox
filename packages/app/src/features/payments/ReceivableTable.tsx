import { AppButton, AppCheckbox, AppTable } from '@nennbox/ui';
import type { Receivable } from '@nennbox/contracts';
import { formatMoney } from '../../format.js';
import {
  dueText,
  entryLabel,
  groupMethodLabel,
  payerLabel,
  statusLabel,
} from './paymentsModel.js';
import './payments.css';

/** Desktop table of the open items: one row per invoice, checkbox column for bulk actions. */
export function ReceivableTable({
  items,
  canWrite,
  selected,
  onToggle,
  onOpen,
}: {
  items: Receivable[];
  canWrite: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  return (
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
      {items.map((row) => (
        <tr key={row.invoiceId}>
          {canWrite && (
            <td>
              <AppCheckbox
                label={`${payerLabel(row)} auswählen`}
                visuallyHiddenLabel
                checked={selected.has(row.invoiceId)}
                disabled={row.openCents <= 0}
                onChange={() => onToggle(row.invoiceId)}
              />
            </td>
          )}
          <td>
            <AppButton
              tone="ghost"
              className="nb-pay-row-button"
              aria-label={`Rechnung von ${payerLabel(row)} öffnen`}
              onClick={() => onOpen(row.invoiceId)}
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
                          groupMethodLabel[m === 'manual' ? 'transfer' : m],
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
  );
}
