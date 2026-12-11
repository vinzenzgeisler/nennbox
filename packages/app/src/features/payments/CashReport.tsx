import { useState } from 'react';
import { AppButton, AppTextInput } from '@nennbox/ui';
import { formatMoney, formatDay } from '../../format.js';
import type { CashSession } from './cashApi.js';
import { parseAmount } from './paymentsModel.js';
import { downloadFile } from './paymentsApi.js';
import { cashApi } from './cashApi.js';
import { CashDialog } from './CashDialog.js';

export function CashReport({
  session,
  eventId,
  closing,
  busy,
  error,
  currency,
  onClose,
  onConfirm,
}: {
  session: CashSession;
  eventId: string;
  closing: boolean;
  busy: boolean;
  error: string | undefined;
  currency: string;
  onClose: () => void;
  onConfirm: (cents: number) => void;
}) {
  const [downloadError, setDownloadError] = useState<string>();
  const [counted, setCounted] = useState('');
  const parsedCents = /^0([,.]00?)?$/.test(counted.trim())
    ? 0
    : parseAmount(counted);
  const cents =
    parsedCents !== null && parsedCents <= 2147483647 ? parsedCents : null;
  return (
    <CashDialog
      title={closing ? 'Kasse abschließen' : 'Kassenbericht'}
      onClose={onClose}
      busy={busy}
      error={error ?? downloadError}
      {...(closing
        ? {
            confirmLabel: 'Gezählten Bestand bestätigen und abschließen',
            disabled: cents === null,
            onConfirm: () => {
              if (cents !== null) onConfirm(cents);
            },
          }
        : {})}
    >
      <h3>{session.label}</h3>
      <p>
        {session.actor} · Geöffnet {formatDay(session.openedAt)}
      </p>
      <dl className="nb-cash-report">
        <dt>Anfangsbestand (Wechselgeld)</dt>
        <dd>{formatMoney(session.openingCashCents, currency)}</dd>
        <dt>Bar-Soll (inkl. Anfangsbestand)</dt>
        <dd>{formatMoney(session.cashCents, currency)}</dd>
        <dt>Karte gebucht</dt>
        <dd>{formatMoney(session.cardCents, currency)}</dd>
        <dt>Einnahmen gesamt (netto)</dt>
        <dd>
          {formatMoney(
            session.cashCents - session.openingCashCents + session.cardCents,
            currency,
          )}
        </dd>
        {session.closedAt && (
          <>
            <dt>Abgeschlossen</dt>
            <dd>{formatDay(session.closedAt)}</dd>
            <dt>Bar gezählt (Ist)</dt>
            <dd>{formatMoney(session.countedCashCents ?? 0, currency)}</dd>
            <dt>Differenz (Ist − Soll)</dt>
            <dd>{formatMoney(session.differenceCents ?? 0, currency)}</dd>
          </>
        )}
      </dl>
      <p>
        Dieser Einnahmebericht enthält nur hier kassierte Zahlungen. Korrekturen
        vor Abschluss sind netto berücksichtigt; spätere Korrekturen und
        Erstattungen stehen im Zahlungsbereich und ändern diesen Abschluss
        nicht.
      </p>
      {session.payments.length > 0 && (
        <ul
          className="nb-cash-results"
          aria-label="Buchungen dieser Kassensitzung"
        >
          {session.payments.map((payment) => (
            <li key={payment.id}>
              <span>
                {payment.reference} ·{' '}
                {payment.method === 'cash' ? 'Bar' : 'Karte'} ·{' '}
                {formatMoney(payment.amountCents, currency)}
                {payment.reversedCents !== 0 &&
                  ` · Korrektur: ${formatMoney(payment.reversedCents, currency)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {session.closedAt && (
        <AppButton
          onClick={async () => {
            if (
              !(await downloadFile(
                cashApi.reportPath(eventId, session.id),
                'Kassenabschluss.pdf',
              ))
            )
              setDownloadError(
                'Der Kassenabschluss konnte nicht geladen werden.',
              );
          }}
        >
          Abschluss-PDF herunterladen
        </AppButton>
      )}
      {closing && (
        <>
          <AppTextInput
            label="Gezählter Bargeldbestand"
            inputMode="decimal"
            value={counted}
            onChange={(event) => setCounted(event.target.value)}
          />
          {cents !== null && (
            <p>
              Differenz (Ist − Soll):{' '}
              {formatMoney(cents - session.cashCents, currency)}
            </p>
          )}
          <p>
            Wechselgeld im gezählten Bargeldbestand mitzählen. Der Abschluss ist
            endgültig. Danach sind keine Buchungen in dieser Sitzung mehr
            möglich.
          </p>
        </>
      )}
    </CashDialog>
  );
}
