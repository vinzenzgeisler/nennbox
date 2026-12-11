import { z } from 'zod';
import { adminFetch } from '../../auth.js';
import { apiRequest } from '../remote/apiRequest.js';
import { send, failureMessage, type MutationOutcome } from './paymentsApi.js';

const Cents = z.number().int();
const ProposalSchema = z.object({
  confidence: z.enum(['certain', 'check', 'none']),
  reason: z.enum([
    'reference_amount',
    'reference_partial',
    'reference_overpayment',
    'name_amount',
    'already_paid',
    'cancelled',
    'currency',
    'ambiguous',
    'no_match',
  ]),
  invoiceId: z.string().nullable(),
  openCents: Cents.nullable(),
  bookable: z.boolean(),
});
export const BankLineSchema = z.object({
  id: z.string(),
  status: z.enum(['open', 'booked', 'ignored']),
  bookingDate: z.string(),
  amountCents: Cents,
  currency: z.string(),
  payerName: z.string().nullable(),
  payerIban: z.string().nullable(),
  remittance: z.string(),
  proposal: ProposalSchema.nullable(),
  invoice: z
    .object({
      id: z.string(),
      paymentReference: z.string(),
      payerName: z.string(),
      openCents: Cents,
    })
    .nullable(),
  bookingReversed: z.boolean().default(false),
  paymentId: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  ignoreReason: z.string().nullable(),
});
export type BankLine = z.infer<typeof BankLineSchema>;
export const BankListSchema = z.object({
  counts: z.object({
    certain: Cents,
    check: Cents,
    none: Cents,
    booked: Cents,
    reversed: Cents.default(0),
    ignored: Cents,
  }),
  openCents: Cents,
  items: z.array(BankLineSchema),
  total: Cents,
});
export type BankBucket =
  'certain' | 'check' | 'none' | 'booked' | 'reversed' | 'ignored';

/** Zero-based column indexes the user chose for a CSV export. */
export interface CsvMapping {
  headerRow: number;
  date: number;
  amount: number | null;
  credit: number | null;
  remittance: number[];
  payerName: number | null;
  payerIban: number | null;
  currency: number | null;
  bankReference: number | null;
  /** Soll/Haben column of an unsigned amount: only credits (H) are imported. */
  indicator?: number | null | undefined;
  /** Status column: pending postings (vorgemerkt) are skipped. */
  status?: number | null | undefined;
}
const MappingSchema = z.object({
  headerRow: z.number().int(),
  date: z.number().int(),
  amount: z.number().int().nullable(),
  credit: z.number().int().nullable(),
  remittance: z.array(z.number().int()),
  payerName: z.number().int().nullable(),
  payerIban: z.number().int().nullable(),
  currency: z.number().int().nullable(),
  bankReference: z.number().int().nullable(),
  indicator: z.number().int().nullable().optional(),
  status: z.number().int().nullable().optional(),
});
export const BankPreviewSchema = z.object({
  format: z.enum(['camt053', 'csv']),
  needsMapping: z.boolean(),
  preview: z
    .object({
      headers: z.array(z.string()),
      headerRow: z.number().int(),
      mapping: MappingSchema.nullable(),
      sample: z.array(z.array(z.string())),
    })
    .nullable(),
  credits: Cents.default(0),
  skipped: Cents.default(0),
  duplicates: Cents.default(0),
  totalCents: Cents.default(0),
  sample: z
    .array(
      z.object({
        bookingDate: z.string(),
        amountCents: Cents,
        payerName: z.string().nullable(),
        remittance: z.string(),
      }),
    )
    .default([]),
});
export type BankPreview = z.infer<typeof BankPreviewSchema>;

const area = (eventId: string) =>
  `/admin/events/${encodeURIComponent(eventId)}/payments/bank`;

async function upload<T extends z.ZodType>(
  eventId: string,
  action: 'preview' | 'import',
  file: File,
  mapping: CsvMapping | undefined,
  schema: T,
): Promise<{ ok: true; body: z.infer<T> } | { ok: false; message: string }> {
  const form = new FormData();
  form.set('file', file);
  if (mapping) form.set('mapping', JSON.stringify(mapping));
  try {
    const response = await adminFetch(`${area(eventId)}/${action}`, {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
    });
    const payload: unknown = await response.json().catch(() => null);
    const parsed = schema.safeParse(payload);
    if (response.ok && parsed.success) return { ok: true, body: parsed.data };
    const error = (payload as { error?: string } | null)?.error;
    return {
      ok: false,
      message:
        response.status === 422 && error
          ? error
          : failureMessage(response.status, payload),
    };
  } catch {
    return { ok: false, message: 'Der Server ist nicht erreichbar.' };
  }
}

const ImportResultSchema = z.object({
  added: Cents,
  duplicates: Cents,
  skipped: Cents,
});

export const bankApi = {
  list: (
    eventId: string,
    bucket: BankBucket,
    offset: number,
    signal: AbortSignal,
  ) =>
    apiRequest(
      `${area(eventId)}?bucket=${bucket}&limit=50&offset=${offset}`,
      BankListSchema,
      { signal },
    ),
  preview: (eventId: string, file: File, mapping?: CsvMapping) =>
    upload(eventId, 'preview', file, mapping, BankPreviewSchema),
  importFile: (eventId: string, file: File, mapping?: CsvMapping) =>
    upload(eventId, 'import', file, mapping, ImportResultSchema),
  confirm: (
    eventId: string,
    lineId: string,
    invoiceId: string,
  ): Promise<MutationOutcome> =>
    send(
      `${area(eventId)}/lines/${encodeURIComponent(lineId)}/confirm`,
      'POST',
      {
        invoiceId,
      },
    ),
  ignore: (
    eventId: string,
    lineId: string,
    reason: string,
  ): Promise<MutationOutcome> =>
    send(
      `${area(eventId)}/lines/${encodeURIComponent(lineId)}/ignore`,
      'POST',
      {
        reason,
      },
    ),
  reopen: (eventId: string, lineId: string): Promise<MutationOutcome> =>
    send(
      `${area(eventId)}/lines/${encodeURIComponent(lineId)}/reopen`,
      'POST',
      {},
    ),
};
