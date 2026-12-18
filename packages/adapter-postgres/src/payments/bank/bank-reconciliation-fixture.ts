import { afterAll, beforeAll } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankLineHashes, type BankStatementLine } from '@nennbox/core';
import { createDatabase, migrate } from '../../database-service.js';
import { workbasketSeed } from '../../workbasket-test-fixture.js';
import { createBankStatementRepository } from './bank-reconciliation.js';
import { createInvoicePaymentRepository } from '../../billing-payments.js';
import { createPaymentsAreaRepository } from '../../payments-area-repository.js';
import { invoices } from '../../schema/billing.js';
import { people, registrationGroups } from '../../schema/entries.js';

export const creditLine = (
  extra: Partial<BankStatementLine> = {},
): BankStatementLine => ({
  bookingDate: '2026-05-12',
  amountCents: 9000,
  currency: 'EUR',
  payerName: 'Hans Wurst',
  payerIban: 'DE11222233334444555566',
  remittance: 'Nenngeld',
  creditorReference: null,
  bankReference: null,
  ...extra,
});

/** One tenant per call with an event, a payer and helpers to add invoices and import lines. */
export function bankFixture() {
  const url = process.env.NENNBOX_TEST_DATABASE_URL;
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  let seed: ReturnType<typeof workbasketSeed>;
  const organizations: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    handle = await createDatabase(url!);
    seed = workbasketSeed(handle.db);
  }, 60_000);
  afterAll(async () => {
    if (!handle) return;
    try {
      await handle.db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const org of organizations) {
          await tx.execute(
            sql`delete from email_outbox where organization_id = ${org}`,
          );
          await tx.execute(
            sql`delete from event where organization_id = ${org}`,
          );
          await tx.execute(sql`delete from organization where id = ${org}`);
        }
      });
    } finally {
      await handle.pool.end();
    }
  });
  async function fixture(permissions = ['payment:write', 'payment:read']) {
    const a = await seed('bank-' + organizations.length);
    organizations.push(a.org.id);
    const ctx = { ...a.ctx, permissions: new Set(permissions) };
    const bank = createBankStatementRepository(handle.db);
    const payments = createInvoicePaymentRepository(handle.db);
    const area = createPaymentsAreaRepository(handle.db, {
      providerConfigured: false,
    });
    let counter = 0;
    const addInvoice = async (
      totalCents: number,
      payer?: { firstName: string; lastName: string },
    ) => {
      counter++;
      const personId = payer
        ? (
            await handle.db
              .insert(people)
              .values({
                organizationId: a.org.id,
                firstName: payer.firstName,
                lastName: payer.lastName,
                dateOfBirth: '1990-01-01',
              })
              .returning()
          )[0]!.id
        : a.group.personId;
      const [group] =
        counter === 1 && !payer
          ? [a.group]
          : await handle.db
              .insert(registrationGroups)
              .values({
                organizationId: a.org.id,
                eventId: a.event.id,
                personId,
              })
              .returning();
      const [invoice] = await handle.db
        .insert(invoices)
        .values({
          organizationId: a.org.id,
          eventId: a.event.id,
          registrationGroupId: group!.id,
          totalCents,
          currency: 'EUR',
          paymentReference: `RF18${String(counter).padStart(8, '0')}${a.org.id
            .slice(0, 4)
            .toUpperCase()
            .replace(/[^0-9A-Z]/g, '0')}`,
        })
        .returning();
      return invoice!;
    };
    const importLines = (lines: BankStatementLine[], actor = 'tester') =>
      bank.importLines(ctx, a.event.id, {
        format: 'csv',
        lines,
        hashes: bankLineHashes(lines),
        skipped: 0,
        actor,
      });
    /** A second event of the same tenant with one invoice, to import the same statement twice. */
    const addEvent = async (totalCents: number, slug: string) => {
      const [event] = (
        await handle.db.execute<{
          id: string;
        }>(sql`insert into event (organization_id, slug, name, starts_on, ends_on)
          values (${a.org.id}, ${slug}, ${slug}, '2030-08-01', '2030-08-01') returning id`)
      ).rows;
      const [group] = (
        await handle.db.execute<{
          id: string;
        }>(sql`insert into registration_group (organization_id, event_id, person_id)
          values (${a.org.id}, ${event!.id}, ${a.group.personId}) returning id`)
      ).rows;
      const [invoice] = (
        await handle.db.execute<{
          id: string;
        }>(sql`insert into invoice (organization_id, event_id, registration_group_id, total_cents, currency, payment_reference)
          values (${a.org.id}, ${event!.id}, ${group!.id}, ${totalCents}, 'EUR', ${'RF99' + slug.toUpperCase().replace(/[^A-Z0-9]/g, '0')}) returning id`)
      ).rows;
      return {
        eventId: event!.id,
        invoiceId: invoice!.id,
        importLines: (lines: BankStatementLine[]) =>
          bank.importLines(ctx, event!.id, {
            format: 'csv',
            lines,
            hashes: bankLineHashes(lines),
            skipped: 0,
            actor: 'tester',
          }),
      };
    };
    const lineIds = async (event = a.event.id) =>
      (
        await handle.db.execute<{
          id: string;
        }>(sql`select id from bank_statement_line
          where organization_id = ${a.org.id} and event_id = ${event} order by booking_date, amount_cents, id`)
      ).rows.map((row) => row.id);
    const ledger = async (invoiceId: string) =>
      (
        await handle.db.execute<{
          amount: number;
          method: string;
        }>(sql`select amount_cents as amount, method
          from invoice_payment where organization_id = ${a.org.id} and invoice_id = ${invoiceId} order by occurred_at, id`)
      ).rows;
    return {
      a,
      ctx,
      bank,
      payments,
      area,
      addInvoice,
      addEvent,
      importLines,
      lineIds,
      ledger,
    };
  }
  return {
    get handle() {
      return handle;
    },
    fixture,
  };
}
