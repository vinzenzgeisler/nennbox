import { useState } from 'react';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import { AppButton, AppInlineEdit, AppTextInput } from '@nennbox/ui';
import { adminFetch } from '../../../auth.js';
import { formatAmountInput, formatMoney } from '../../../format.js';
import { assignedNumber, numberWish } from '../entryStartNumber.js';
import type { Outcome } from '../AdminEntriesModel.js';
import type { EntryAdminAction } from './useEntryDetailApi.js';
import { entryInlineCopy } from './entry-inline-copy.js';
const copy = entryInlineCopy.de.messages;
const labels = { saveLabel: copy.save, cancelLabel: copy.cancel };
export type PropertyEditorProps = {
  entry: Entry;
  busy: boolean;
  numberRequest?: number | undefined;
  onUpdated: (entry: Entry) => void;
  performAdminAction: (action: EntryAdminAction) => Promise<Outcome>;
  onSaved?: (() => void) | undefined;
  onPayments?: (() => void) | undefined;
};
export function EntryNumberEditor({
  entry,
  busy,
  numberRequest,
  onUpdated,
  onSaved,
}: PropertyEditorProps) {
  const number = assignedNumber(entry);
  const wish = numberWish(entry);
  return (
    <AppInlineEdit
      {...labels}
      label={copy.number}
      editLabel={copy.numberEdit}
      display={
        number
          ? number + ' · ' + copy.confirmed
          : entry.availableActions?.includes('start_number')
            ? copy.assign
            : '—'
      }
      value={number ?? ''}
      request={numberRequest ?? 0}
      editable={entry.availableActions?.includes('start_number') ?? false}
      busy={busy}
      inputProps={{ maxLength: 16 }}
      hint={(wish ? copy.wish + ': ' + wish + '. ' : '') + copy.remove}
      onSave={async (value) => {
        if (!entry.availableActions?.includes('start_number'))
          return { ok: false, message: copy.forbidden };
        try {
          const response = await adminFetch(
            '/admin/events/' +
              encodeURIComponent(entry.eventId) +
              '/entries/' +
              encodeURIComponent(entry.id) +
              '/start-number',
            {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ startNumber: value.trim() || null }),
            },
          );
          if (!response.ok) return { ok: false, message: copy.numberError };
          try {
            const detail = await adminFetch(
              '/admin/entries/' + encodeURIComponent(entry.id),
            );
            if (!detail.ok) throw new Error();
            onUpdated(EntryResponse.parse(await detail.json()));
          } catch {
            return { ok: false, message: copy.refreshError };
          }
          onSaved?.();
          return { ok: true };
        } catch {
          return { ok: false, message: copy.networkError };
        }
      }}
    />
  );
}
export function parseInlineAmount(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}
export function EntryAmountEditor({
  entry,
  busy,
  performAdminAction,
  onPayments,
}: PropertyEditorProps) {
  const [reason, setReason] = useState('');
  const invoice = entry.adminDetails?.invoice;
  const cents = entry.priceSnapshot?.totalCents ?? invoice?.totalCents;
  const currency = entry.priceSnapshot?.currency ?? invoice?.currency ?? 'EUR';
  if (cents === undefined) return <>—</>;
  return (
    <AppInlineEdit
      {...labels}
      label={copy.amount + ' (' + currency + ')'}
      editLabel={copy.amountEdit}
      display={formatMoney(cents, currency)}
      value={formatAmountInput(cents)}
      editable={entry.availableActions?.includes('adjust_amount') ?? false}
      busy={busy}
      inputProps={{ inputMode: 'decimal', maxLength: 16 }}
      onSave={async (value) => {
        if (!entry.availableActions?.includes('adjust_amount'))
          return { ok: false, message: copy.forbidden };
        const amountCents = parseInlineAmount(value);
        if (amountCents === null)
          return { ok: false, message: copy.invalidAmount };
        if (amountCents === cents) return { ok: true };
        if (!reason.trim()) return { ok: false, message: copy.reasonRequired };
        if (entry.revision === undefined)
          return { ok: false, message: copy.versionMissing };
        try {
          const result = await performAdminAction({
            kind: 'adjust_amount',
            amountCents,
            reason: reason.trim(),
            expectedVersion: entry.revision,
          });
          if (result.ok) setReason('');
          return result;
        } catch {
          return { ok: false, message: copy.networkError };
        }
      }}
    >
      {(value) => {
        const next = parseInlineAmount(value);
        if (next === cents) return null;
        return (
          <>
            <p>
              {copy.previous}: {formatMoney(cents, currency)} · {copy.next}:{' '}
              {next === null ? '—' : formatMoney(next, currency)} ·{' '}
              {copy.difference}:{' '}
              {next === null ? '—' : formatMoney(next - cents, currency)}
            </p>
            <AppTextInput
              label={copy.reason}
              value={reason}
              required
              maxLength={500}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
            />
            {invoice?.paidAt && (
              <p>
                {copy.paymentHint}{' '}
                {onPayments && (
                  <AppButton tone="ghost" onClick={onPayments}>
                    {copy.payments}
                  </AppButton>
                )}
              </p>
            )}
          </>
        );
      }}
    </AppInlineEdit>
  );
}
