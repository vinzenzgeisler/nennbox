import { z } from 'zod';
import {
  BankFileError,
  bankLineHashes,
  readBankFile,
  type BankActionResult,
  type CsvMapping,
  type RequestContext,
} from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const uuid = z.string().uuid();
const base = '/admin/events/:eventId/payments/bank';
const actorOf = (ctx: RequestContext) =>
  ctx.subject
    ? `${ctx.subject.issuer}#${ctx.subject.subject}`
    : ctx.correlationId;

const column = z.number().int().min(0).max(100);
const MappingSchema = z
  .object({
    headerRow: z.number().int().min(0).max(60),
    date: column,
    amount: column.nullable(),
    credit: column.nullable(),
    remittance: z.array(column).max(6),
    payerName: column.nullable(),
    payerIban: column.nullable(),
    currency: column.nullable(),
    bankReference: column.nullable(),
    indicator: column.nullable().optional(),
    status: column.nullable().optional(),
  })
  .strict()
  .refine((m) => m.amount !== null || m.credit !== null);
const ListQuery = z.object({
  bucket: z
    .enum(['certain', 'check', 'none', 'booked', 'reversed', 'ignored'])
    .default('certain'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
const Confirm = z.object({ invoiceId: uuid }).strict();
const Ignore = z.object({ reason: z.string().trim().min(1).max(200) }).strict();

/** Reads the multipart upload: the bank file and, for CSV, the chosen column mapping. */
async function readUpload(raw: Request) {
  const form = await raw.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return null;
  const mappingText = form?.get('mapping');
  let mapping: CsvMapping | undefined;
  if (typeof mappingText === 'string' && mappingText) {
    const parsed = MappingSchema.safeParse(safeJson(mappingText));
    if (!parsed.success) return null;
    mapping = parsed.data;
  }
  return { bytes: new Uint8Array(await file.arrayBuffer()), mapping };
}
const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const FAILURE_STATUS: Record<string, 404 | 409> = {
  not_found: 404,
  already_resolved: 409,
  invoice_closed: 409,
  exceeds_open: 409,
  currency_mismatch: 409,
  already_booked_elsewhere: 409,
};

/**
 * Kontoauszug-Abgleich (#287). Reading, import, confirmation and
 * ignoring all need `payment:write`, the permission that books payments: the list carries the
 * full IBAN, name and remittance text of third parties, which no read-only role may see. Nothing is booked by
 * the import itself.
 */
export function registerBankStatementRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  const bank = deps.paymentsArea?.bank;
  if (!bank) return;
  const notFound = (c: { json: (b: unknown, s: 404) => Response }) =>
    c.json({ error: 'Not found' }, 404);

  app.get(base, async (c) => {
    const guard = await requireMember(c.req.raw, 'payment:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    const query = ListQuery.safeParse(
      Object.fromEntries(new URL(c.req.url).searchParams),
    );
    if (!uuid.safeParse(eventId).success) return notFound(c);
    if (!query.success) return c.json({ error: 'Invalid request' }, 400);
    const result = await bank.list(guard.context, eventId, query.data);
    return result ? c.json(result) : notFound(c);
  });

  for (const action of ['preview', 'import'] as const)
    app.post(`${base}/${action}`, async (c) => {
      const guard = await requireMember(c.req.raw, 'payment:write');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const eventId = c.req.param('eventId');
      if (!uuid.safeParse(eventId).success) return notFound(c);
      const upload = await readUpload(c.req.raw);
      if (!upload) return c.json({ error: 'Invalid request' }, 400);
      const ctx = guard.context;
      const methods = await deps.paymentsArea.activeMethods(ctx, eventId);
      if (!methods) return notFound(c);
      if (!methods.transfer)
        return c.json({ error: 'Not possible', reason: 'disabled' }, 409);
      try {
        const read = readBankFile(upload.bytes, upload.mapping);
        const statement = read.statement;
        const preview = read.kind === 'csv' ? read.preview : null;
        if (!statement)
          return action === 'preview'
            ? c.json({ format: 'csv', needsMapping: true, preview })
            : c.json(
                {
                  error: 'Bitte die Spalten zuordnen.',
                  code: 'mapping_required',
                },
                422,
              );
        const hashes = bankLineHashes(statement.lines);
        if (action === 'preview') {
          const known = await bank.knownCount(ctx, eventId, hashes);
          return c.json({
            format: statement.format,
            needsMapping: false,
            preview,
            credits: statement.lines.length,
            skipped: statement.skipped,
            duplicates: known ?? 0,
            totalCents: statement.lines.reduce((s, l) => s + l.amountCents, 0),
            sample: statement.lines.slice(0, 5).map((line) => ({
              bookingDate: line.bookingDate,
              amountCents: line.amountCents,
              payerName: line.payerName,
              remittance: line.remittance.slice(0, 140),
            })),
          });
        }
        const result = await bank.importLines(ctx, eventId, {
          format: statement.format,
          lines: statement.lines,
          hashes,
          skipped: statement.skipped,
          actor: actorOf(ctx),
        });
        return result ? c.json(result, 201) : notFound(c);
      } catch (error) {
        if (error instanceof BankFileError)
          return c.json({ error: error.message, code: error.code }, 422);
        throw error;
      }
    });

  const answer = (
    c: {
      json: (body: unknown, status?: 200 | 404 | 409) => Response;
    },
    result: BankActionResult,
  ) => {
    if (result.ok) return c.json(result, 200);
    return result.reason === 'not_found'
      ? c.json({ error: 'Not found' }, 404)
      : c.json(
          { error: 'Not possible', reason: result.reason },
          FAILURE_STATUS[result.reason] ?? 409,
        );
  };
  for (const action of ['confirm', 'ignore', 'reopen'] as const)
    app.post(`${base}/lines/:lineId/${action}`, async (c) => {
      const guard = await requireMember(c.req.raw, 'payment:write');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const eventId = c.req.param('eventId');
      const lineId = c.req.param('lineId');
      if (!uuid.safeParse(eventId).success || !uuid.safeParse(lineId).success)
        return notFound(c);
      const body: unknown = await c.req.json().catch(() => null);
      const ctx = guard.context;
      const actor = actorOf(ctx);
      if (action === 'confirm') {
        const parsed = Confirm.safeParse(body);
        if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
        return answer(
          c,
          await bank.confirm(ctx, eventId, lineId, {
            invoiceId: parsed.data.invoiceId,
            actor,
          }),
        );
      }
      if (action === 'ignore') {
        const parsed = Ignore.safeParse(body);
        if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
        return answer(
          c,
          await bank.ignore(ctx, eventId, lineId, {
            reason: parsed.data.reason,
            actor,
          }),
        );
      }
      return answer(c, await bank.reopen(ctx, eventId, lineId, actor));
    });
}
