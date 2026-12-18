import { sql } from 'drizzle-orm';
import type { BankImportResult, BankStatementRepository } from '@nennbox/core';
import type { Database, TransactionDatabase } from '../../database.js';
import { rowsOf } from '../../payments-area-common.js';
import { loadBankLines } from './bank-reconciliation-view.js';
import {
  confirmBankLine,
  ignoreBankLine,
  reopenBankLine,
} from './bank-reconciliation-booking.js';

const need = (
  ctx: { permissions: ReadonlySet<string> },
  permission: string,
) => {
  if (!ctx.permissions.has(permission)) throw new Error('Forbidden');
};

const eventOf = async (
  tx: Pick<TransactionDatabase, 'execute'>,
  org: string,
  event: string,
) =>
  rowsOf(
    await tx.execute(
      sql`select 1 from event where organization_id = ${org} and id = ${event} for share`,
    ),
  ).length > 0;

/**
 * Statement import and reconciliation (#287). Lines are tenant- and event-scoped; money is
 * booked only on confirmation, through the invoice ledger (see bank-reconciliation-booking).
 */
export function createBankStatementRepository(
  db: Database,
): BankStatementRepository {
  return {
    async knownCount(ctx, eventId, hashes) {
      need(ctx, 'payment:write');
      if (!(await eventOf(db, ctx.organizationId, eventId))) return null;
      const [row] = rowsOf<{ known: number }>(
        await db.execute(sql`select count(*)::int as known from bank_statement_line
          where organization_id = ${ctx.organizationId} and event_id = ${eventId}
          and line_hash in (select jsonb_array_elements_text(${JSON.stringify(hashes)}::jsonb))`),
      );
      return row?.known ?? 0;
    },
    async importLines(ctx, eventId, input) {
      need(ctx, 'payment:write');
      const org = ctx.organizationId;
      return db.transaction(async (tx): Promise<BankImportResult | null> => {
        if (!(await eventOf(tx, org, eventId))) return null;
        // One import per event at a time keeps the duplicate count exact.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`bank-import${org}${eventId}`}, 0))`,
        );
        const known = new Set(
          rowsOf<{ line_hash: string }>(
            await tx.execute(sql`select line_hash from bank_statement_line
              where organization_id = ${org} and event_id = ${eventId}
              and line_hash in (select jsonb_array_elements_text(${JSON.stringify(input.hashes)}::jsonb))`),
          ).map((row) => row.line_hash),
        );
        const fresh = input.lines
          .map((line, index) => ({ line, hash: input.hashes[index]! }))
          .filter((item) => !known.has(item.hash));
        const duplicates = input.lines.length - fresh.length;
        const [created] = rowsOf<{ id: string }>(
          await tx.execute(sql`insert into bank_statement_import
            (organization_id, event_id, format, actor, line_count, duplicate_count, skipped_count)
            values (${org}, ${eventId}, ${input.format}, ${input.actor}, ${fresh.length}, ${duplicates}, ${input.skipped})
            returning id`),
        );
        if (fresh.length)
          await tx.execute(sql`insert into bank_statement_line
            (organization_id, event_id, import_id, line_hash, booking_date, amount_cents, currency,
             payer_name, payer_iban, remittance, bank_reference)
            select ${org}, ${eventId}, ${created!.id}, t.h, t.d, t.a, t.c, t.n, t.ib, t.r, t.b
            from jsonb_to_recordset(${JSON.stringify(
              fresh.map(({ line, hash }) => ({
                h: hash,
                d: line.bookingDate,
                a: line.amountCents,
                c: line.currency,
                n: line.payerName,
                ib: line.payerIban,
                r: line.remittance,
                b: line.bankReference,
              })),
            )}::jsonb) as t(h text, d date, a int, c text, n text, ib text, r text, b text)`);
        const details = {
          importId: created!.id,
          format: input.format,
          added: fresh.length,
          duplicates,
          skipped: input.skipped,
        };
        await tx.execute(sql`insert into event_payment_audit (organization_id, event_id, action, actor, details)
          values (${org}, ${eventId}, 'bank_import', ${input.actor}, ${JSON.stringify(details)}::jsonb)`);
        return {
          importId: created!.id,
          added: fresh.length,
          duplicates,
          skipped: input.skipped,
        };
      });
    },
    async list(ctx, eventId, query) {
      need(ctx, 'payment:write');
      if (!(await eventOf(db, ctx.organizationId, eventId))) return null;
      return loadBankLines(db, ctx.organizationId, eventId, query);
    },
    confirm: (ctx, eventId, lineId, input) =>
      confirmBankLine(db, ctx, eventId, lineId, input),
    ignore: (ctx, eventId, lineId, input) =>
      ignoreBankLine(db, ctx, eventId, lineId, input),
    reopen: (ctx, eventId, lineId, actor) =>
      reopenBankLine(db, ctx, eventId, lineId, actor),
  };
}
