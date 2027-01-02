import { expect } from 'vitest';
import { sql } from 'drizzle-orm';
import {
  deriveInvoiceStatus,
  holdsClassSeat,
  releasesPlace,
  type EntryWorkflow,
} from '@nennbox/core';
import { entryHoldsClassSeat } from './entry-occupancy.js';
import { fee, type VariantFixture } from './workflow-variants-fixture.js';

export interface MoneyExpectation {
  received: number;
  refunded: number;
}
export interface Checkpoint {
  entries: number;
  seats: number;
  money: Map<string, MoneyExpectation>;
}
interface EntryRow {
  id: string;
  registration_group_id: string;
  acceptance_status: string;
  category: string;
  acceptance_category: string;
  assigned_start_number: string | null;
  requested_start_number: string | null;
  offer_open: boolean;
  sql_seat: boolean;
  sql_place: boolean;
  start_fee_deferred: boolean;
  workflow: EntryWorkflow;
}

/** Independent core rule and fixed scenario expectations versus actual DB rows. */
export async function assertVariant(f: VariantFixture, checkpoint: Checkpoint) {
  const entryResult = await f.db.execute(sql`
    SELECT entry.id, entry.registration_group_id, entry.acceptance_status,
      entry.acceptance_category, entry.assigned_start_number, entry.requested_start_number,
      entry.start_fee_deferred, r.workflow,
      entry_status_category(entry.organization_id,entry.workflow_revision_id,entry.acceptance_status) AS category,
      coalesce(entry.waitlist_confirmation_deadline > now(),false) AS offer_open,
      coalesce(${entryHoldsClassSeat()},false) AS sql_seat,
      entry_category_holds_place(entry.acceptance_category) AS sql_place
    FROM entry JOIN entry_workflow_revision r ON r.organization_id=entry.organization_id AND r.id=entry.workflow_revision_id
    WHERE entry.organization_id=${f.org.id} AND entry.event_id=${f.event.id} AND entry.deleted_at IS NULL ORDER BY entry.id`);
  const rows = entryResult.rows as unknown as EntryRow[];
  expect(rows).toHaveLength(checkpoint.entries);
  const expectedClaims: string[] = [];
  for (const row of rows) {
    expect(row.acceptance_category).toBe(row.category);
    expect(row.assigned_start_number).toBe(f.numbers.get(row.id));
    expect(row.start_fee_deferred).toBe(row.category === 'waitlisted');
    expect(row.sql_seat, row.id).toBe(
      holdsClassSeat(row.category, row.offer_open),
    );
    expect(row.sql_place, row.id).toBe(!releasesPlace(row.category));
    const status = row.workflow.statuses.find(
      (s) => (s.id ?? s.key) === row.acceptance_status,
    );
    expect(status, 'every pin resolves').toBeDefined();
    expect(
      row.workflow.transitions.some((t) => t.from === row.acceptance_status),
      'live entry has a valid next transition',
    ).toBe(true);
    if (!releasesPlace(row.category))
      for (const number of new Set(
        [row.assigned_start_number, row.requested_start_number].filter(
          (n) => n !== null,
        ),
      ))
        expectedClaims.push(row.id + ':' + number);
  }
  const seats = rows.filter((row) => row.sql_seat).length;
  expect(seats).toBe(checkpoint.seats);
  expect(seats).toBeLessThanOrEqual(1);
  expect(1 - seats).toBe(1 - checkpoint.seats);
  const claims = (
    await f.pool.query(
      'SELECT entry_id,start_number FROM entry_start_number_claim WHERE organization_id=$1 AND event_id=$2 ORDER BY entry_id,start_number',
      [f.org.id, f.event.id],
    )
  ).rows;
  expect(claims.map((c) => c.entry_id + ':' + c.start_number).sort()).toEqual(
    expectedClaims.sort(),
  );
  expect(new Set(claims.map((c) => c.start_number)).size).toBe(claims.length);
  // One independently priced public submission per group; waiting fees stay deferred.
  const invoices = (
    await f.pool.query(
      'SELECT id,registration_group_id,total_cents,status FROM invoice WHERE organization_id=$1 AND event_id=$2 ORDER BY id',
      [f.org.id, f.event.id],
    )
  ).rows;
  expect(invoices).toHaveLength(checkpoint.entries);
  for (const invoice of invoices) {
    const members = rows.filter(
      (r) => r.registration_group_id === invoice.registration_group_id,
    );
    expect(members).toHaveLength(1);
    const total = members[0]!.category === 'waitlisted' ? 0 : fee;
    expect(invoice.total_cents).toBe(total);
    const payments = (
      await f.pool.query(
        'SELECT id,amount_cents,method,reverses_payment_id,provider_refund_id FROM invoice_payment WHERE organization_id=$1 AND invoice_id=$2 ORDER BY id',
        [f.org.id, invoice.id],
      )
    ).rows;
    const expected = checkpoint.money.get(invoice.id) ?? {
      received: 0,
      refunded: 0,
    };
    const received = payments
      .filter((p) => p.amount_cents > 0)
      .reduce((sum, p) => sum + p.amount_cents, 0);
    const refunded = payments
      .filter((p) => p.amount_cents < 0)
      .reduce((sum, p) => sum - p.amount_cents, 0);
    expect({ received, refunded }).toEqual(expected);
    expect(refunded).toBeLessThanOrEqual(received);
    expect(payments).toHaveLength(
      Number(expected.received > 0) + Number(expected.refunded > 0),
    );
    for (const payment of payments) {
      expect(payment.method).toBe(f.variant.method);
      if (payment.amount_cents < 0)
        expect(
          Boolean(payment.reverses_payment_id || payment.provider_refund_id),
        ).toBe(true);
    }
    expect(invoice.status).toBe(
      deriveInvoiceStatus(total, received - refunded),
    );
  }
  const orphaned = await f.pool.query(
    `SELECT p.id FROM invoice_payment p
    LEFT JOIN invoice i ON i.organization_id=p.organization_id AND i.id=p.invoice_id
    WHERE p.organization_id=$1 AND (i.id IS NULL OR NOT EXISTS (
      SELECT 1 FROM entry e WHERE e.organization_id=i.organization_id AND e.registration_group_id=i.registration_group_id))`,
    [f.org.id],
  );
  expect(orphaned.rows).toEqual([]);
  return { rows, claims, invoices };
}

export async function assertWaiver(
  f: VariantFixture,
  entryId: string,
  onEventDay = false,
) {
  const entry = await f.entries.getById(f.ctx, entryId);
  expect(entry).not.toBeNull();
  const waiver = entry!.statusProjection?.dimensions.find(
    (d) => d.key === 'waiver',
  );
  if (f.variant.waiver === 'off') {
    expect(waiver).toMatchObject({ meaning: 'not_relevant', required: false });
    expect(
      entry!.documentProjection?.lines.some((line) => line.kind === 'waiver'),
    ).toBe(false);
  } else if (f.variant.waiver === 'on_site' && !onEventDay) {
    expect(waiver).toMatchObject({ meaning: 'in_progress', deferred: true });
  } else {
    expect(waiver).toMatchObject({ meaning: 'missing' });
  }
}
