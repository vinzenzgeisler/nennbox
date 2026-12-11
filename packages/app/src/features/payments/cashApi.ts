import { z } from 'zod';
import { apiRequest } from '../remote/apiRequest.js';
import { send } from './paymentsApi.js';

// Runtime validation of the cash-desk read model.
export const CashSessionSchema = z.object({
  payments: z
    .array(
      z.object({
        id: z.string(),
        invoiceId: z.string(),
        reference: z.string(),
        method: z.string(),
        amountCents: z.number().int(),
        reversedCents: z.number().int().default(0),
        occurredAt: z.string(),
      }),
    )
    .default([]),
  id: z.string(),
  label: z.string(),
  actor: z.string(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  openingCashCents: z.number().int().min(0).default(0),
  cashCents: z.number().int(),
  cardCents: z.number().int(),
  countedCashCents: z.number().int().nullable(),
  differenceCents: z.number().int().nullable(),
});
export type CashSession = z.infer<typeof CashSessionSchema>;
const path = (eventId: string) =>
  `/admin/events/${encodeURIComponent(eventId)}/payments/cash`;
const sessionPath = (eventId: string, sessionId: string) =>
  `${path(eventId)}/${encodeURIComponent(sessionId)}`;

export const cashApi = {
  sessions: (eventId: string, signal: AbortSignal) =>
    apiRequest(
      path(eventId),
      z.object({ sessions: z.array(CashSessionSchema) }),
      { signal },
    ),
  reports: (eventId: string, signal: AbortSignal) =>
    apiRequest(
      `${path(eventId)}/reports`,
      z.object({ sessions: z.array(CashSessionSchema) }),
      { signal },
    ),
  reportPath: (eventId: string, sessionId: string) =>
    `${sessionPath(eventId, sessionId)}/report.pdf`,
  open: (eventId: string, label: string, openingCashCents = 0) =>
    send(path(eventId), 'POST', { label, openingCashCents }),
  book: (
    eventId: string,
    sessionId: string,
    invoiceId: string,
    method: 'cash' | 'card',
    expectedOpenCents: number,
  ) =>
    send(`${sessionPath(eventId, sessionId)}/book`, 'POST', {
      invoiceId,
      method,
      expectedOpenCents,
    }),
  close: (eventId: string, sessionId: string, countedCashCents: number) =>
    send(`${sessionPath(eventId, sessionId)}/close`, 'POST', {
      countedCashCents,
    }),
};

/** Scanner keyboards paste text. Recognize explicit reference fields, never opaque portal tokens. */
export function cashSearchText(input: string): string {
  const text = input.trim();
  try {
    const data: unknown = JSON.parse(text);
    if (data && typeof data === 'object') {
      const fields = data as Record<string, unknown>;
      for (const key of [
        'paymentReference',
        'reference',
        'startNumber',
        'entryId',
      ]) {
        if (typeof fields[key] === 'string') return fields[key].trim();
      }
    }
  } catch {
    /* Plain references and URLs are also supported. */
  }
  try {
    const url = new URL(text);
    for (const key of [
      'paymentReference',
      'reference',
      'startNumber',
      'entryId',
    ]) {
      const value = url.searchParams.get(key);
      if (value) return value;
    }
  } catch {
    /* Not a URL: use the literal name, number or reference. */
  }
  return text;
}
