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
import { formatMoney } from '../../format.js';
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

/** Reasons the API names in a 409 answer. */
const failures: Record<string, string> = {
  closed:
    'Diese Kassensitzung ist bereits abgeschlossen. Bitte schließe die Ansicht und lade die Kasse neu.',
  disabled:
    'Diese Zahlungsart ist für die Veranstaltung nicht aktiv: Zahlung vor Ort bzw. Überweisung.',
  conflict:
    'Der offene Betrag hat sich geändert. Es wurde nichts gebucht. Bitte schließe die Ansicht und wähle die Rechnung erneut aus.',
  has_payments:
    'Die Rechnung hat bereits Zahlungen oder eine laufende Online-Zahlung und kann nicht storniert werden.',
  not_actionable:
    'Dieser Auftrag kann in seinem Zustand nicht geändert werden.',
  amount_unavailable: 'Der Betrag übersteigt, was online gezahlt wurde.',
  not_due: 'Es sind keine weiteren Erinnerungsstufen vorgesehen.',
  not_open: 'Die Rechnung ist nicht mehr offen.',
  archived:
    'Die Veranstaltung ist archiviert. Das ist dort nicht mehr möglich; eingegangene Zahlungen lassen sich weiterhin buchen.',
  no_recipient: 'Für diese Nennung liegt keine E-Mail-Adresse vor.',
  duplicate: 'Diese Erinnerung wurde bereits versendet.',
  not_found: 'Der Eintrag wurde nicht gefunden. Bitte lade die Ansicht neu.',
  invalid:
    'Die Eingaben sind ungültig. Bitte prüfe sie und versuche es erneut.',
  already_resolved:
    'Dieser Eingang wurde inzwischen bearbeitet. Es wurde nichts gebucht. Bitte lade die Liste neu.',
  invoice_closed:
    'Die Rechnung ist bereits bezahlt oder storniert. Es wurde nichts gebucht.',
  exceeds_open:
    'Der Betrag übersteigt den offenen Betrag der Rechnung. Es wurde nichts gebucht.',
  currency_mismatch: 'Die Währung des Eingangs weicht von der Rechnung ab.',
  already_booked_elsewhere:
    'Dieser Eingang wurde bereits in einer anderen Veranstaltung gebucht.',
};
export const failureText = (reason: string | undefined): string =>
  (reason && failures[reason]) || 'Die Aktion war nicht möglich.';

/**
 * The words for a refused action, from status and body. The API answers a missing record with a
 * bare 404, invalid money input with 400 and states other than the expected with 409 + reason.
 */
export function failureMessage(status: number, payload: unknown): string {
  const body = (payload ?? {}) as { error?: string; reason?: string };
  if (status === 401)
    return 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.';
  if (status === 403) return 'Dafür fehlt dir die Berechtigung.';
  if (status === 404) return failures.not_found!;
  if (status === 400)
    return body.error === 'Invalid payment'
      ? 'Die Buchung wurde abgelehnt. Der Betrag muss größer als 0 sein und eine Notiz ist Pflicht.'
      : 'Die Eingaben sind ungültig. Bitte prüfe Betrag, Datum, Prozentwert (0 bis 100) und Begründung.';
  if (status === 409)
    return body.reason
      ? failureText(body.reason)
      : 'Der Stand hat sich zwischenzeitlich geändert. Bitte lade die Ansicht neu und versuche es erneut.';
  if (status >= 500)
    return 'Der Server konnte die Aktion nicht ausführen. Bitte versuche es später erneut.';
  return failureText(body.reason);
}

export async function send(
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
    return { ok: false, message: failureMessage(response.status, payload) };
  } catch {
    return { ok: false, message: 'Der Server ist nicht erreichbar.' };
  }
}

type BookBody = {
  amountCents: number;
  method: 'transfer' | 'cash' | 'card';
  reason: string;
  receivedOn?: string;
};

/**
 * Two people at the till can book the same invoice. The server books every valid request, so a
 * second booking would silently overpay. Re-reading the invoice right before booking shows the
 * other booking to the person who is about to repeat it. Not atomic, but it closes the window
 * from "dialog opened" to "confirmed". A failing re-read does not block the booking.
 */
async function bookingConflict(
  invoiceId: string,
  expectedOpenCents: number,
): Promise<string | null> {
  try {
    const fresh = await apiRequest(
      `/admin/invoices/${enc(invoiceId)}/payment-detail`,
      ReceivableDetailSchema,
    );
    const { status, openCents, currency } = fresh.receivable;
    if (status === 'cancelled')
      return 'Die Rechnung wurde inzwischen storniert. Es wurde nichts gebucht.';
    if (openCents !== expectedOpenCents)
      return `Auf dieser Rechnung wurde inzwischen gebucht, offen sind jetzt ${formatMoney(openCents, currency)}. Es wurde nichts gebucht. Prüfe die Buchungen, bevor du erneut buchst.`;
  } catch {
    // Unreadable now: let the booking itself answer.
  }
  return null;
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
  async book(
    invoiceId: string,
    body: BookBody,
    expectedOpenCents?: number,
  ): Promise<MutationOutcome> {
    if (expectedOpenCents !== undefined) {
      const conflict = await bookingConflict(invoiceId, expectedOpenCents);
      if (conflict) return { ok: false, message: conflict };
    }
    return send(`/admin/invoices/${enc(invoiceId)}/book`, 'POST', body);
  },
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
