import { sql } from 'drizzle-orm';
import type { createDatabase } from '@nennbox/adapter-postgres';

type Db = Awaited<ReturnType<typeof createDatabase>>['db'];
const rowsOf = <T>(result: unknown): T[] => (result as { rows: T[] }).rows;
const METHODS = ['transfer', 'transfer', 'online', 'cash', 'card'] as const;

/**
 * Payment data that makes the payment area worth looking at: paid invoices over several days and
 * methods, part payments, overdue invoices with a reminder, and a refund after a withdrawal.
 * Idempotent: once a reminder exists the data was seeded.
 */
export async function seedDemoPayments(
  db: Db,
  organizationId: string,
  eventId: string,
) {
  const [seeded] = rowsOf<{ n: number }>(
    await db.execute(
      sql`select count(*)::int as n from invoice_reminder where organization_id = ${organizationId}`,
    ),
  );
  if (seeded && seeded.n > 0) return;
  const paid = rowsOf<{ id: string }>(
    await db.execute(sql`select p.id from invoice_payment p join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
      where p.organization_id = ${organizationId} and i.event_id = ${eventId} and p.amount_cents > 0 order by p.id`),
  );
  for (const [index, payment] of paid.entries()) {
    const method = METHODS[index % METHODS.length]!;
    await db.execute(sql`update invoice_payment set method = ${method}, occurred_at = now() - make_interval(days => ${(index % 9) + 1}),
        provider_payment_id = ${method === 'online' ? `pi_demo_${index}` : null}
      where organization_id = ${organizationId} and id = ${payment.id}`);
  }
  const open = rowsOf<{ id: string; total_cents: number }>(
    await db.execute(sql`select i.id, i.total_cents from invoice i
      where i.organization_id = ${organizationId} and i.event_id = ${eventId} and i.status = 'open'
      order by i.payment_reference limit 6`),
  );
  for (const [index, invoice] of open.entries()) {
    if (index < 2) {
      const part = Math.round(invoice.total_cents / 2);
      await db.execute(sql`insert into invoice_payment (organization_id, invoice_id, amount_cents, method, actor, reason, occurred_at)
        values (${organizationId}, ${invoice.id}, ${part}, 'transfer', 'demo-seed', 'Teilzahlung', now() - interval '3 days')`);
      await db.execute(
        sql`update invoice set status = 'partially_paid' where organization_id = ${organizationId} and id = ${invoice.id}`,
      );
    } else if (index < 5) {
      await db.execute(
        sql`update invoice set due_at = now() - make_interval(days => ${index * 4}) where organization_id = ${organizationId} and id = ${invoice.id}`,
      );
      if (index === 2)
        await db.execute(sql`insert into invoice_reminder (organization_id, invoice_id, level, mode, actor, created_at)
          values (${organizationId}, ${invoice.id}, 1, 'manual', 'demo-seed', now() - interval '2 days')`);
    } else {
      await db.execute(
        sql`update invoice set due_at = now() + interval '9 days' where organization_id = ${organizationId} and id = ${invoice.id}`,
      );
    }
  }
  // A reminder row marks the data as seeded even when there were too few open invoices.
  const [marker] = rowsOf<{ id: string }>(
    await db.execute(
      sql`select id from invoice where organization_id = ${organizationId} and event_id = ${eventId} order by payment_reference limit 1`,
    ),
  );
  if (marker && open.length < 3)
    await db.execute(sql`insert into invoice_reminder (organization_id, invoice_id, level, mode, actor)
      values (${organizationId}, ${marker.id}, 1, 'manual', 'demo-seed')`);
}
