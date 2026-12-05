import {
  BulkActionResultSchema,
  JournalPageSchema,
  PaymentOverviewSchema,
  PaymentTimingSettingsSchema,
  ReceivableDetailSchema,
  ReceivableListSchema,
  RefundQueueSchema,
  type BulkActionRequest,
  type PaymentTimingSettings,
} from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { apiRequest } from '../remote/apiRequest.js';

const enc = encodeURIComponent;
const area = (eventId: string) => `/admin/events/${enc(eventId)}/payments`;
const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
};

export type MutationOutcome =
  { ok: true; body: unknown } | { ok: false; message: string };

const failures: Record<string, string> = {
  has_payments:
    'Die Rechnung hat bereits Zahlungen oder eine laufende Online-Zahlung und kann nicht storniert werden.',
  not_actionable:
    'Dieser Auftrag kann in seinem Zustand nicht geändert werden.',
  amount_unavailable: 'Der Betrag übersteigt, was online gezahlt wurde.',
  not_due: 'Es sind keine weiteren Erinnerungsstufen vorgesehen.',
  not_open: 'Die Rechnung ist nicht mehr offen.',
  archived: 'Die Veranstaltung ist archiviert.',
  no_recipient: 'Für diese Nennung liegt keine E-Mail-Adresse vor.',
  duplicate: 'Diese Erinnerung wurde bereits versendet.',
};
export const failureText = (reason: string | undefined): string =>
  (reason && failures[reason]) || 'Die Aktion war nicht möglich.';

async function send(
  path: string,
  method: 'POST' | 'PUT',
  body: unknown,
): Promise<MutationOutcome> {
  try {
    const response = await adminFetch(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      credentials: 'same-origin',
    });
    const payload: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, body: payload };
    if (response.status === 403)
      return { ok: false, message: 'Dafür fehlt dir die Berechtigung.' };
    const reason = (payload as { reason?: string } | null)?.reason;
    return { ok: false, message: failureText(reason) };
  } catch {
    return { ok: false, message: 'Der Server ist nicht erreichbar.' };
  }
}

export type ReceivableParams = {
  scope: 'open' | 'paid' | 'all';
  filter?: 'overdue' | 'partial' | undefined;
  method?: string | undefined;
  search?: string | undefined;
  sort: 'due' | 'open' | 'payer' | 'reference';
  limit: number;
  offset: number;
};
export type JournalParams = {
  from?: string | undefined;
  to?: string | undefined;
  method?: string | undefined;
  kind?: string | undefined;
  limit: number;
  offset: number;
};

export const paymentsApi = {
  overview: (eventId: string, signal: AbortSignal) =>
    apiRequest(`${area(eventId)}/overview`, PaymentOverviewSchema, { signal }),
  receivables: (
    eventId: string,
    params: ReceivableParams,
    signal: AbortSignal,
  ) =>
    apiRequest(
      `${area(eventId)}/receivables${query(params)}`,
      ReceivableListSchema,
      { signal },
    ),
  detail: (invoiceId: string, signal: AbortSignal) =>
    apiRequest(
      `/admin/invoices/${enc(invoiceId)}/payment-detail`,
      ReceivableDetailSchema,
      { signal },
    ),
  journal: (eventId: string, params: JournalParams, signal: AbortSignal) =>
    apiRequest(`${area(eventId)}/journal${query(params)}`, JournalPageSchema, {
      signal,
    }),
  refunds: (eventId: string, signal: AbortSignal) =>
    apiRequest(`${area(eventId)}/refunds`, RefundQueueSchema, { signal }),
  timing: (eventId: string, signal: AbortSignal) =>
    apiRequest(`${area(eventId)}/timing`, PaymentTimingSettingsSchema, {
      signal,
    }),
  saveTiming: (eventId: string, settings: PaymentTimingSettings) =>
    send(`${area(eventId)}/timing`, 'PUT', settings),
  book: (
    invoiceId: string,
    body: {
      amountCents: number;
      method: 'transfer' | 'cash' | 'card';
      reason: string;
      receivedOn?: string;
    },
  ) => send(`/admin/invoices/${enc(invoiceId)}/book`, 'POST', body),
  remind: (invoiceId: string) =>
    send(`/admin/invoices/${enc(invoiceId)}/reminders`, 'POST', {}),
  cancel: (invoiceId: string, reason: string) =>
    send(`/admin/invoices/${enc(invoiceId)}/cancel`, 'POST', { reason }),
  async bulk(eventId: string, body: BulkActionRequest) {
    const outcome = await send(`${area(eventId)}/bulk`, 'POST', body);
    if (!outcome.ok) return outcome;
    const parsed = BulkActionResultSchema.safeParse(outcome.body);
    return parsed.success
      ? { ok: true as const, results: parsed.data.results }
      : { ok: false as const, message: 'Unerwartete Antwort.' };
  },
  refundAction: (
    intentId: string,
    action: 'reopen' | 'adjust' | 'manual',
    body: Record<string, unknown>,
  ) =>
    send(
      `/admin/payment-refund-intents/${enc(intentId)}/${action}`,
      'POST',
      body,
    ),
};

/** Files need the session token, so they are fetched and saved instead of linked. */
export async function downloadFile(
  path: string,
  filename: string,
  open = false,
): Promise<boolean> {
  try {
    const response = await adminFetch(path, { cache: 'no-store' });
    if (!response.ok) return false;
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    if (open) link.target = '_blank';
    else link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return true;
  } catch {
    return false;
  }
}
export const journalCsvPath = (eventId: string, params: JournalParams) =>
  `${area(eventId)}/journal.csv${query({ ...params, limit: undefined, offset: undefined })}`;
export const receiptPath = (paymentId: string) =>
  `/admin/payments/${enc(paymentId)}/receipt.pdf`;
