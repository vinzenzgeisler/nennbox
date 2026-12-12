import { useState } from 'react';
import {
  AppButton,
  AppStatusPill,
  AppTable,
  AppValueRow,
  BottomSheet,
  MobileRow,
  useCompactTouch,
} from '@nennbox/ui';
import { formatDay, formatMoney } from '../../format.js';
import type { BankLine } from './bankApi.js';
import { payerText, reasonLabel, unbookableNote } from './bankModel.js';

export type LineAction = 'confirm' | 'assign' | 'ignore' | 'reopen';
type Props = {
  items: BankLine[];
  canWrite: boolean;
  busy: boolean;
  onAction: (line: BankLine, action: LineAction) => void;
};
const tone = { certain: 'zu', check: 'vor', none: 'offen' } as const;

const proposalText = (line: BankLine): string => {
  if (line.status === 'booked' && line.bookingReversed)
    return `Buchung auf ${line.invoice?.paymentReference ?? 'Rechnung'} storniert. Wieder öffnen, um den Eingang neu zuzuordnen.`;
  if (line.status === 'booked')
    return `Gebucht auf ${line.invoice?.paymentReference ?? 'Rechnung'}`;
  if (line.status === 'ignored') return line.ignoreReason ?? 'Ignoriert';
  if (!line.proposal) return '';
  const target = line.invoice
    ? `${line.invoice.payerName} (${line.invoice.paymentReference})`
    : null;
  return target
    ? `${target}: ${reasonLabel[line.proposal.reason]}`
    : reasonLabel[line.proposal.reason];
};

/** The buttons a line offers: confirm a bookable proposal, assign by hand, ignore or reopen. */
function Actions({
  line,
  busy,
  onAction,
}: {
  line: BankLine;
  busy: boolean;
  onAction: Props['onAction'];
}) {
  if (line.status === 'booked' && !line.bookingReversed) return <span>–</span>;
  if (line.status === 'booked' || line.status === 'ignored')
    return (
      <AppButton disabled={busy} onClick={() => onAction(line, 'reopen')}>
        Wieder öffnen
      </AppButton>
    );
  const bookable = line.proposal?.bookable && line.proposal.invoiceId;
  return (
    <div className="nb-app-inline">
      {bookable && (
        <AppButton
          tone="primary"
          disabled={busy}
          onClick={() => onAction(line, 'confirm')}
        >
          Bestätigen und buchen
        </AppButton>
      )}
      <AppButton disabled={busy} onClick={() => onAction(line, 'assign')}>
        {bookable ? 'Andere Rechnung' : 'Rechnung zuordnen'}
      </AppButton>
      <AppButton disabled={busy} onClick={() => onAction(line, 'ignore')}>
        Ignorieren
      </AppButton>
    </div>
  );
}

export function BankLineList({ items, canWrite, busy, onAction }: Props) {
  const compact = useCompactTouch();
  const [openId, setOpenId] = useState<string | null>(null);
  const line = items.find((item) => item.id === openId) ?? null;
  const act = (target: BankLine, action: LineAction) => {
    setOpenId(null);
    onAction(target, action);
  };
  if (compact)
    return (
      <>
        <ul
          className="nb-mrows nb-mgroup nb-pay-group"
          aria-label="Zahlungseingänge"
        >
          {items.map((item) => (
            <MobileRow
              key={item.id}
              title={payerText(item)}
              detail={`${formatDay(item.bookingDate)} · ${item.status === 'ignored' ? 'Ignoriert' : item.status === 'booked' ? (item.bookingReversed ? 'Storniert' : 'Gebucht') : item.proposal ? { certain: 'Sicher', check: 'Prüfen', none: 'Offen' }[item.proposal.confidence] : 'Offen'} · ${item.remittance || 'ohne Verwendungszweck'}`}
              tone={item.proposal ? tone[item.proposal.confidence] : 'zu'}
              value={formatMoney(item.amountCents, item.currency)}
              onOpen={() => setOpenId(item.id)}
            />
          ))}
        </ul>
        <BottomSheet
          open={line !== null}
          title={
            line
              ? `Eingang ${formatMoney(line.amountCents, line.currency)}`
              : 'Eingang'
          }
          closeLabel="Schließen"
          onClose={() => setOpenId(null)}
          footer={
            line && canWrite ? (
              <div className="nb-sheet-actions">
                <Actions line={line} busy={busy} onAction={act} />
              </div>
            ) : undefined
          }
        >
          {line && (
            <div className="nb-app-stack">
              <AppValueRow label="Datum">
                {formatDay(line.bookingDate)}
              </AppValueRow>
              <AppValueRow label="Zahler">{payerText(line)}</AppValueRow>
              <AppValueRow label="Verwendungszweck">
                {line.remittance || '–'}
              </AppValueRow>
              <AppValueRow label="Zuordnung">
                {proposalText(line) || '–'}
              </AppValueRow>
            </div>
          )}
        </BottomSheet>
      </>
    );
  return (
    <AppTable
      headers={[
        'Datum',
        'Zahler',
        'Verwendungszweck',
        'Betrag',
        'Zuordnung',
        'Aktionen',
      ]}
    >
      {items.map((item) => (
        <tr key={item.id}>
          <td>{formatDay(item.bookingDate)}</td>
          <td>
            <strong>{payerText(item)}</strong>
            {item.payerIban && (
              <span className="nb-pay-sub">{item.payerIban}</span>
            )}
          </td>
          <td className="nb-pay-text">{item.remittance || '–'}</td>
          <td className="nb-pay-money">
            {formatMoney(item.amountCents, item.currency)}
          </td>
          <td>
            {item.proposal && (
              <AppStatusPill status={tone[item.proposal.confidence]}>
                {
                  { certain: 'Sicher', check: 'Prüfen', none: 'Offen' }[
                    item.proposal.confidence
                  ]
                }
              </AppStatusPill>
            )}
            <span className="nb-pay-sub">{proposalText(item)}</span>
            {unbookableNote(item) && item.proposal?.invoiceId && (
              <span className="nb-pay-sub">Kann so nicht gebucht werden.</span>
            )}
          </td>
          <td>
            {canWrite ? (
              <Actions line={item} busy={busy} onAction={onAction} />
            ) : (
              '–'
            )}
          </td>
        </tr>
      ))}
    </AppTable>
  );
}
