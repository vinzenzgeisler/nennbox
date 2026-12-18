import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankLineHashes } from '@nennbox/core';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';
import { enableArchiveSystemOp } from '../../guards/archive-system-op.js';
import { expireLegalPersonalData } from '../../retention-accounting.js';
import { eraseEventParticipants } from '../../event-retention-erase.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const all = { bucket: 'certain', limit: 50, offset: 0 } as const;
describe.skipIf(!url)('bank statement boundaries', () => {
  const h = bankFixture();
  const db = () => h.handle.db;

  it('keeps tenants apart: foreign events, lines and invoices are not found', async () => {
    const own = await h.fixture();
    const foreign = await h.fixture();
    const ownInvoice = await own.addInvoice(9000);
    const foreignInvoice = await foreign.addInvoice(9000);
    await own.importLines([creditLine()]);
    await foreign.importLines([
      creditLine({ remittance: foreignInvoice.paymentReference }),
    ]);
    const [ownLine] = await own.lineIds();
    const [foreignLine] = await foreign.lineIds();
    // Own context against the foreign event.
    expect(await own.bank.list(own.ctx, foreign.a.event.id, all)).toBeNull();
    expect(
      await own.importLines([creditLine()]).then(() =>
        own.bank.importLines(own.ctx, foreign.a.event.id, {
          format: 'csv',
          lines: [creditLine()],
          hashes: bankLineHashes([creditLine()]),
          skipped: 0,
          actor: 'x',
        }),
      ),
    ).toBeNull();
    expect(
      await own.bank.knownCount(own.ctx, foreign.a.event.id, []),
    ).toBeNull();
    for (const [event, line, invoice] of [
      [foreign.a.event.id, foreignLine!, foreignInvoice.id],
      [own.a.event.id, foreignLine!, ownInvoice.id],
      [own.a.event.id, ownLine!, foreignInvoice.id],
    ] as const)
      expect(
        await own.bank.confirm(own.ctx, event, line, {
          invoiceId: invoice,
          actor: 'x',
        }),
      ).toEqual({ ok: false, reason: 'not_found' });
    // Ignoring and reopening need the line to belong to the caller's tenant and event.
    for (const [event, line] of [
      [foreign.a.event.id, foreignLine!],
      [own.a.event.id, foreignLine!],
    ] as const) {
      expect(
        await own.bank.ignore(own.ctx, event, line, {
          reason: 'x',
          actor: 'x',
        }),
      ).toEqual({ ok: false, reason: 'not_found' });
      expect(await own.bank.reopen(own.ctx, event, line, 'x')).toEqual({
        ok: false,
        reason: 'not_found',
      });
    }
    expect(await own.ledger(foreignInvoice.id)).toEqual([]);
    expect(await own.ledger(ownInvoice.id)).toEqual([]);
    // The foreign tenant's invoices never become proposals for own lines.
    const list = await own.bank.list(own.ctx, own.a.event.id, {
      ...all,
      bucket: 'none',
    });
    expect(list!.items.map((i) => i.invoice)).toEqual([null]);
  });

  it('rejects an invoice of another event of the same tenant', async () => {
    const f = await h.fixture();
    await f.importLines([creditLine()]);
    const [event2] = (
      await db().execute<{
        id: string;
      }>(sql`insert into event (organization_id, slug, name, starts_on, ends_on)
      values (${f.a.org.id}, 'zwei', 'Zwei', '2030-08-01', '2030-08-01') returning id`)
    ).rows;
    const [group] = (
      await db().execute<{
        id: string;
      }>(sql`insert into registration_group (organization_id, event_id, person_id)
      values (${f.a.org.id}, ${event2!.id}, ${f.a.group.personId}) returning id`)
    ).rows;
    const [invoice] = (
      await db().execute<{
        id: string;
      }>(sql`insert into invoice (organization_id, event_id, registration_group_id, total_cents, currency, payment_reference)
      values (${f.a.org.id}, ${event2!.id}, ${group!.id}, 9000, 'EUR', 'RF99ANDERES') returning id`)
    ).rows;
    const [line] = await f.lineIds();
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: invoice!.id,
        actor: 'x',
      }),
    ).toEqual({ ok: false, reason: 'not_found' });
  });

  it('needs payment:write to import, book and even look (payers are third parties)', async () => {
    const writer = await h.fixture();
    const invoice = await writer.addInvoice(9000);
    await writer.importLines([creditLine()]);
    const [line] = await writer.lineIds();
    const reader = { ...writer.ctx, permissions: new Set(['payment:read']) };
    const nobody = { ...writer.ctx, permissions: new Set(['entry:read']) };
    const event = writer.a.event.id;
    expect(await writer.bank.list(writer.ctx, event, all)).not.toBeNull();
    for (const ctx of [reader, nobody])
      await expect(writer.bank.list(ctx, event, all)).rejects.toThrow(
        'Forbidden',
      );
    for (const ctx of [reader, nobody]) {
      await expect(
        writer.bank.confirm(ctx, event, line!, {
          invoiceId: invoice.id,
          actor: 'x',
        }),
      ).rejects.toThrow('Forbidden');
      await expect(
        writer.bank.ignore(ctx, event, line!, { reason: 'x', actor: 'x' }),
      ).rejects.toThrow('Forbidden');
      await expect(writer.bank.reopen(ctx, event, line!, 'x')).rejects.toThrow(
        'Forbidden',
      );
      await expect(
        writer.bank.importLines(ctx, event, {
          format: 'csv',
          lines: [creditLine()],
          hashes: bankLineHashes([creditLine()]),
          skipped: 0,
          actor: 'x',
        }),
      ).rejects.toThrow('Forbidden');
    }
    expect(await writer.ledger(invoice.id)).toEqual([]);
  });

  it('is enforced by the database: no direct booking, edits, regress or deletes', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine(), creditLine({ amountCents: 500 })]);
    const [small, big] = await f.lineIds();
    const fails = (statement: ReturnType<typeof sql>) =>
      expect(db().execute(statement)).rejects.toThrow();
    // A booked status without a matching transfer payment of exactly that amount.
    await fails(
      sql`update bank_statement_line set status = 'booked', payment_id = null, resolved_by = 'x', resolved_at = now() where id = ${big}`,
    );
    await db()
      .execute(sql`insert into invoice_payment (id, organization_id, invoice_id, amount_cents, actor, reason, method)
      values ('00000000-0000-4000-8000-000000000bb1', ${f.a.org.id}, ${invoice.id}, 8999, 'x', 'y', 'transfer'),
             ('00000000-0000-4000-8000-000000000bb2', ${f.a.org.id}, ${invoice.id}, 9000, 'x', 'y', 'cash')`);
    await fails(
      sql`update bank_statement_line set status = 'booked', payment_id = '00000000-0000-4000-8000-000000000bb1', resolved_by = 'x', resolved_at = now() where id = ${big}`,
    );
    await fails(
      sql`update bank_statement_line set status = 'booked', payment_id = '00000000-0000-4000-8000-000000000bb2', resolved_by = 'x', resolved_at = now() where id = ${big}`,
    );
    await fails(
      sql`update bank_statement_line set amount_cents = 1 where id = ${big}`,
    );
    await fails(
      sql`update bank_statement_line set line_hash = repeat('a', 64) where id = ${big}`,
    );
    await fails(
      sql`update bank_statement_line set payer_name = 'Anderer' where id = ${big}`,
    );
    await fails(sql`delete from bank_statement_line where id = ${big}`);
    await fails(
      sql`delete from bank_statement_import where organization_id = ${f.a.org.id}`,
    );
    await fails(
      sql`update bank_statement_import set line_count = 99 where organization_id = ${f.a.org.id}`,
    );
    await fails(sql`insert into bank_statement_line (organization_id, event_id, import_id, line_hash, booking_date, amount_cents, currency, status, resolved_by, resolved_at, ignore_reason)
      select organization_id, event_id, import_id, repeat('b', 64), booking_date, 1, 'EUR', 'ignored', 'x', now(), 'x' from bank_statement_line where id = ${big}`);
    await fails(sql`insert into bank_statement_line (organization_id, event_id, import_id, line_hash, booking_date, amount_cents, currency)
      select organization_id, event_id, import_id, repeat('c', 64), booking_date, -5, 'EUR' from bank_statement_line where id = ${big}`);
    await f.bank.ignore(f.ctx, f.a.event.id, small!, {
      reason: 'x',
      actor: 'k',
    });
    await fails(
      sql`update bank_statement_line set status = 'booked', payment_id = '00000000-0000-4000-8000-000000000bb1', resolved_by = 'x', resolved_at = now() where id = ${small}`,
    );
  });

  it('erases payer data after ten full calendar years and annotations on event erasure', async () => {
    const f = await h.fixture();
    await f.importLines([
      creditLine({
        bookingDate: '2010-03-01',
        remittance: 'alt',
        bankReference: 'B-1',
      }),
      creditLine(),
    ]);
    const [old, recent] = await f.lineIds();
    await f.bank.ignore(f.ctx, f.a.event.id, old!, {
      reason: 'privater Grund',
      actor: 'issuer#person',
    });
    await expireLegalPersonalData(db(), f.a.org.id);
    const rows = await db().execute<
      Record<string, unknown>
    >(sql`select id, payer_name, payer_iban, remittance, bank_reference, resolved_by, ignore_reason, amount_cents, line_hash, status
      from bank_statement_line where organization_id = ${f.a.org.id}`);
    const byId = new Map(rows.rows.map((r) => [r.id as string, r]));
    expect(byId.get(old!)).toMatchObject({
      payer_name: null,
      payer_iban: null,
      remittance: '',
      bank_reference: null,
      resolved_by: 'retention',
      ignore_reason: '[erased]',
      amount_cents: 9000,
      status: 'ignored',
    });
    expect(byId.get(old!)!.line_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(byId.get(recent!)).toMatchObject({
      payer_name: 'Hans Wurst',
      remittance: 'Nenngeld',
    });
    // Event erasure removes people-linked annotations but keeps the payer data for the retention period.
    await f.bank.ignore(f.ctx, f.a.event.id, recent!, {
      reason: 'Spende von Frau X',
      actor: 'issuer#person',
    });
    await db().transaction(async (tx) => {
      await enableArchiveSystemOp(tx);
      await eraseEventParticipants(tx, f.a.org.id, f.a.event.id);
    });
    const after = await db().execute<Record<string, unknown>>(
      sql`select payer_name, resolved_by, ignore_reason from bank_statement_line where id = ${recent}`,
    );
    expect(after.rows[0]).toEqual({
      payer_name: 'Hans Wurst',
      resolved_by: 'retention',
      ignore_reason: '[erased]',
    });
    const imports = await db().execute<{ actor: string }>(
      sql`select distinct actor from bank_statement_import where organization_id = ${f.a.org.id}`,
    );
    expect(imports.rows).toEqual([{ actor: 'retention' }]);
    const audit = await db().execute<{ actor: string }>(
      sql`select distinct actor from event_payment_audit where organization_id = ${f.a.org.id} and action like 'bank_%'`,
    );
    expect(audit.rows).toEqual([{ actor: 'retention' }]);
  });
});
