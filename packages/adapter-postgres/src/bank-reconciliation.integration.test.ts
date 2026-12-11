import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const all = { bucket: 'certain', limit: 100, offset: 0 } as const;
describe.skipIf(!url)('bank statement reconciliation', () => {
  const h = bankFixture();

  it('imports credits once and recognizes the same and overlapping statements', async () => {
    const f = await h.fixture();
    const first = await f.importLines([
      creditLine(),
      creditLine(),
      creditLine({ amountCents: 1000 }),
    ]);
    expect(first).toMatchObject({ added: 3, duplicates: 0 });
    expect(await f.importLines([creditLine(), creditLine()])).toMatchObject({
      added: 0,
      duplicates: 2,
    });
    expect(
      await f.importLines([creditLine(), creditLine(), creditLine()]),
    ).toMatchObject({ added: 1, duplicates: 2 });
    expect((await f.lineIds()).length).toBe(4);
    const audit = await h.handle.db.execute<{ details: { added: number } }>(
      sql`select details from event_payment_audit where organization_id = ${f.a.org.id} and action = 'bank_import' order by created_at`,
    );
    expect(audit.rows.map((r) => r.details.added)).toEqual([3, 0, 1]);
    expect(JSON.stringify(audit.rows)).not.toContain('Hans');
  });

  it('proposes sure, to-check and unmatched lines against the current invoices', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    const other = await f.addInvoice(5000, {
      firstName: 'Max',
      lastName: 'Mustermann',
    });
    await f.importLines([
      creditLine({ remittance: `Start ${invoice.paymentReference}` }),
      creditLine({
        amountCents: 5000,
        payerName: 'MUSTERMANN, MAX',
        remittance: 'Beitrag',
      }),
      creditLine({ amountCents: 777, remittance: 'Spende' }),
    ]);
    const counts = (await f.bank.list(f.ctx, f.a.event.id, all))!.counts;
    expect(counts).toMatchObject({ certain: 1, check: 1, none: 1, booked: 0 });
    const check = await f.bank.list(f.ctx, f.a.event.id, {
      ...all,
      bucket: 'check',
    });
    expect(check!.items[0]).toMatchObject({
      proposal: { reason: 'name_amount', invoiceId: other.id, bookable: true },
      invoice: { id: other.id, openCents: 5000 },
    });
    expect((await f.bank.list(f.ctx, f.a.event.id, all))!.openCents).toBe(
      14777,
    );
  });

  it('books only on confirmation, through the ledger, with audit and a payment mail', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine({ remittance: invoice.paymentReference })]);
    expect(await f.ledger(invoice.id)).toEqual([]);
    await h.handle.db.execute(
      sql`update registration_group set contact_email = 'zahler@example.test' where id = ${invoice.registrationGroupId}`,
    );
    const [lineId] = await f.lineIds();
    const result = await f.bank.confirm(f.ctx, f.a.event.id, lineId!, {
      invoiceId: invoice.id,
      actor: 'kassenwart',
    });
    expect(result).toMatchObject({ ok: true });
    expect(await f.ledger(invoice.id)).toEqual([
      { amount: 9000, method: 'transfer' },
    ]);
    const rows = await h.handle.db.execute<Record<string, unknown>>(sql`
      select i.status, p.reason, p.occurred_at::date::text as day, (select count(*)::int from invoice_payment_audit_event a where a.payment_id = p.id) as audits,
        (select count(*)::int from email_outbox o where o.organization_id = i.organization_id and o.template_key = 'payment-received') as mails
      from invoice i join invoice_payment p on p.invoice_id = i.id where i.id = ${invoice.id}`);
    expect(rows.rows[0]).toMatchObject({
      status: 'paid',
      reason: 'Kontoauszug-Abgleich vom 12.05.2026',
      day: '2026-05-12',
      audits: 1,
      mails: 1,
    });
    const booked = await f.bank.list(f.ctx, f.a.event.id, {
      ...all,
      bucket: 'booked',
    });
    expect(booked!.items[0]).toMatchObject({
      status: 'booked',
      invoice: { id: invoice.id },
      paymentId: expect.any(String),
    });
    const audit = await h.handle.db.execute(
      sql`select 1 from event_payment_audit where organization_id = ${f.a.org.id} and action = 'bank_line_booked' and actor = 'kassenwart'`,
    );
    expect(audit.rows).toHaveLength(1);
  });

  it('books partial amounts, refuses overpayment, paid and cancelled invoices', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(10000);
    await f.importLines([
      creditLine({ amountCents: 4000 }),
      creditLine({ amountCents: 7000 }),
      creditLine({ amountCents: 6000 }),
    ]);
    // Ordered by amount: 4.000, 6.000, 7.000.
    const [a, c, b] = await f.lineIds();
    const confirm = (line: string) =>
      f.bank.confirm(f.ctx, f.a.event.id, line, {
        invoiceId: invoice.id,
        actor: 'k',
      });
    expect(await confirm(a!)).toMatchObject({ ok: true });
    expect(
      (
        await h.handle.db.execute<{ status: string }>(
          sql`select status from invoice where id = ${invoice.id}`,
        )
      ).rows[0]!.status,
    ).toBe('partially_paid');
    expect(await confirm(b!)).toEqual({ ok: false, reason: 'exceeds_open' });
    expect(await confirm(c!)).toMatchObject({ ok: true });
    expect(await confirm(b!)).toEqual({ ok: false, reason: 'invoice_closed' });
    expect(await f.ledger(invoice.id)).toHaveLength(2);
    const cancelled = await f.addInvoice(500, {
      firstName: 'A',
      lastName: 'B',
    });
    await h.handle.db.execute(
      sql`update invoice set status = 'cancelled' where id = ${cancelled.id}`,
    );
    await f.importLines([creditLine({ amountCents: 500, remittance: 'x' })]);
    const last = (await f.lineIds()).at(0)!;
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, last, {
        invoiceId: cancelled.id,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'invoice_closed' });
  });

  it('lets exactly one of two parallel confirmations of the same line win', async () => {
    const f = await h.fixture();
    const one = await f.addInvoice(9000);
    const two = await f.addInvoice(9000, {
      firstName: 'Zweiter',
      lastName: 'Zahler',
    });
    await f.importLines([creditLine()]);
    const [line] = await f.lineIds();
    const results = await Promise.all([
      f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: one.id,
        actor: 'a',
      }),
      f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: two.id,
        actor: 'b',
      }),
      f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: one.id,
        actor: 'c',
      }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(
      results
        .filter((r) => !r.ok)
        .every((r) => !r.ok && r.reason === 'already_resolved'),
    ).toBe(true);
    expect(
      (await f.ledger(one.id)).length + (await f.ledger(two.id)).length,
    ).toBe(1);
  });

  it('never books more than the invoice when two lines race for it', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(10000);
    await f.importLines([
      creditLine({ amountCents: 6000 }),
      creditLine({ amountCents: 6000, remittance: 'zweite' }),
    ]);
    const [a, b] = await f.lineIds();
    const results = await Promise.all(
      [a!, b!].map((line) =>
        f.bank.confirm(f.ctx, f.a.event.id, line, {
          invoiceId: invoice.id,
          actor: 'k',
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      reason: 'exceeds_open',
    });
    expect((await f.ledger(invoice.id)).reduce((s, r) => s + r.amount, 0)).toBe(
      6000,
    );
  });

  it('races against a manual ledger booking of the same invoice', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine()]);
    const [line] = await f.lineIds();
    await h.handle.db
      .execute(sql`insert into invoice_payment (organization_id, invoice_id, amount_cents, actor, reason, method)
      values (${f.a.org.id}, ${invoice.id}, 9000, 'hand', 'bar', 'cash')`);
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: invoice.id,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'invoice_closed' });
  });

  it('refuses the same bank line twice when it was imported into two events', async () => {
    const f = await h.fixture();
    const [event2] = (
      await h.handle.db.execute<{
        id: string;
      }>(sql`insert into event (organization_id, slug, name, starts_on, ends_on)
      values (${f.a.org.id}, 'zwei', 'Zwei', '2030-08-01', '2030-08-01') returning id`)
    ).rows;
    const invoice = await f.addInvoice(9000);
    const [group2] = (
      await h.handle.db.execute<{
        id: string;
      }>(sql`insert into registration_group (organization_id, event_id, person_id)
      values (${f.a.org.id}, ${event2!.id}, ${f.a.group.personId}) returning id`)
    ).rows;
    const [invoice2] = (
      await h.handle.db.execute<{
        id: string;
      }>(sql`insert into invoice (organization_id, event_id, registration_group_id, total_cents, currency, payment_reference)
      values (${f.a.org.id}, ${event2!.id}, ${group2!.id}, 9000, 'EUR', 'RF99ZWEI0001') returning id`)
    ).rows;
    await f.importLines([creditLine()]);
    await f.bank.importLines(f.ctx, event2!.id, {
      format: 'csv',
      lines: [creditLine()],
      hashes: (
        await h.handle.db.execute<{ line_hash: string }>(
          sql`select line_hash from bank_statement_line where event_id = ${f.a.event.id}`,
        )
      ).rows.map((r) => r.line_hash),
      skipped: 0,
      actor: 't',
    });
    const [l1] = await f.lineIds(f.a.event.id);
    const [l2] = await f.lineIds(event2!.id);
    const results = await Promise.all([
      f.bank.confirm(f.ctx, f.a.event.id, l1!, {
        invoiceId: invoice.id,
        actor: 'a',
      }),
      f.bank.confirm(f.ctx, event2!.id, l2!, {
        invoiceId: invoice2!.id,
        actor: 'b',
      }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      reason: 'already_booked_elsewhere',
    });
  });

  it('ignores, reopens and keeps booked lines final', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine(), creditLine({ amountCents: 123 })]);
    const [small, big] = await f.lineIds();
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, small!, {
        reason: 'Spende',
        actor: 'k',
      }),
    ).toEqual({ ok: true });
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, small!, {
        reason: 'nochmal',
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, small!, {
        invoiceId: invoice.id,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
    const ignored = await f.bank.list(f.ctx, f.a.event.id, {
      ...all,
      bucket: 'ignored',
    });
    expect(ignored!.items[0]).toMatchObject({
      ignoreReason: 'Spende',
      status: 'ignored',
    });
    expect(await f.bank.reopen(f.ctx, f.a.event.id, small!, 'k')).toEqual({
      ok: true,
    });
    expect(
      (await f.bank.list(f.ctx, f.a.event.id, { ...all, bucket: 'none' }))!
        .total,
    ).toBe(2);
    await f.bank.confirm(f.ctx, f.a.event.id, big!, {
      invoiceId: invoice.id,
      actor: 'k',
    });
    expect(await f.bank.reopen(f.ctx, f.a.event.id, big!, 'k')).toEqual({
      ok: false,
      reason: 'already_resolved',
    });
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, big!, {
        reason: 'x',
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
  });

  it('keeps accounting open on an archived event', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine()]);
    await h.handle.db.execute(
      sql`update event set status = 'archived' where id = ${f.a.event.id}`,
    );
    expect(
      await f.importLines([creditLine({ amountCents: 55 })]),
    ).toMatchObject({ added: 1 });
    const [line] = await f.lineIds();
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: invoice.id,
        actor: 'k',
      }),
    ).toMatchObject({ ok: true });
  });
});
