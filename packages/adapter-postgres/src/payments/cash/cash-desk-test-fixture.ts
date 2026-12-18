import { afterAll, beforeAll } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDatabase, migrate } from '../../database-service.js';
import { workbasketSeed } from '../../workbasket-test-fixture.js';
import { createCashDeskRepository } from './cash-desk.js';
import { invoices } from '../../schema/billing.js';

export function cashBoundaryFixture() {
  const url = process.env.NENNBOX_TEST_DATABASE_URL;
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  let seed: ReturnType<typeof workbasketSeed>;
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
            sql`delete from event where organization_id = ${org}`,
          );
          await tx.execute(sql`delete from organization where id = ${org}`);
        }
      });
    } finally {
      await handle.pool.end();
    }
  });
  const organizations: string[] = [];
  async function fixture() {
    const a = await seed('cash-boundary-' + organizations.length);
    organizations.push(a.org.id);
    const ctx = { ...a.ctx, permissions: new Set(['payment:write']) };
    await handle.db.execute(sql`update event set registration_form_config =
      '{"payments":{"onSite":true}}'::jsonb where id = ${a.event.id}`);
    const [invoice] = await handle.db
      .insert(invoices)
      .values({
        organizationId: a.org.id,
        eventId: a.event.id,
        registrationGroupId: a.group.id,
        totalCents: 10000,
        currency: 'EUR',
        paymentReference: crypto.randomUUID(),
      })
      .returning();
    const cash = createCashDeskRepository(handle.db);
    const session = await cash.open(
      ctx,
      a.event.id,
      'cashier',
      'Boundary till',
    );
    return { a, ctx, cash, invoice: invoice!, session };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const book = (f: Fixture, method: 'cash' | 'card' = 'cash') =>
    f.cash.book(f.ctx, f.a.event.id, f.session.id, 'cashier', {
      invoiceId: f.invoice.id,
      method,
      expectedOpenCents: 10000,
    });
  const links = (session: string) =>
    handle.db.execute<{
      payment_id: string;
      method: string;
      amount: number;
    }>(sql`select p.id as payment_id,p.method,p.amount_cents::float8 as amount
    from cash_session_payment cp join invoice_payment p
      on p.organization_id=cp.organization_id and p.id=cp.payment_id
    where cp.session_id=${session} order by p.id`);

  return {
    get handle() {
      return handle;
    },
    fixture,
    book,
    links,
  };
}
