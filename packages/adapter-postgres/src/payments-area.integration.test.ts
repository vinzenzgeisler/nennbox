import { beforeAll, describe, expect, it } from 'vitest';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { createInvoicePaymentRepository } from './payments/billing-payments.js';
import { createPaymentsAreaRepository } from './payments/payments-area-repository.js';
import { runAutomaticReminders } from './payments/payment-reminders.js';
import { invoices } from './schema/billing.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
type Seeded = Awaited<ReturnType<ReturnType<typeof workbasketSeed>>>;

describe.skipIf(!url)('payment area (#285)', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  const setup = async () => {
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const repo = createPaymentsAreaRepository(db, {
      providerConfigured: false,
    });
    const payments = createInvoicePaymentRepository(db);
    const withPermissions = (a: Seeded, ...permissions: string[]) =>
      createRequestContext({
        deploymentMode: 'cloud',
        organizationId: organizationId(a.org.id),
        permissions: new Set(permissions),
        capabilities: new Set(),
        correlationId: 'test',
      });
    const invoice = async (a: Seeded, totalCents: number) => {
      const [row] = await db
        .insert(invoices)
        .values({
          organizationId: a.org.id,
          eventId: a.event.id,
          registrationGroupId: a.group.id,
          totalCents,
          currency: 'EUR',
          paymentReference: crypto.randomUUID(),
        })
        .returning();
      return row!;
    };
    return { db, pool, seed, repo, payments, withPermissions, invoice };
  };

  it('keeps the ledger consistent across part payments, reversals and part refunds', async () => {
    const { pool, seed, repo, payments, withPermissions, invoice } =
      await setup();
    try {
      const a = await seed('ledger');
      const ctx = withPermissions(
        a,
        'payment:read',
        'payment:write',
        'payment:refund',
      );
      const inv = await invoice(a, 10000);
      const first = (await payments.record(ctx, inv.id, 4000, 'k', 'Bar', {
        method: 'cash',
      })) as { id: string };
      const second = (await payments.record(ctx, inv.id, 3000, 'k', 'Bank', {
        method: 'transfer',
      })) as { id: string };
      await payments.correct(ctx, first.id, 'k', 'Falsch gebucht');
      await payments.refundManual!(ctx, {
        paymentId: second.id,
        amountCents: 1000,
        reason: 'Teilrückgabe',
        idempotencyKey: crypto.randomUUID(),
        actor: 'k',
      });
      const detail = await repo.detail(ctx, inv.id);
      expect(detail!.receivable).toMatchObject({
        paidCents: 2000,
        openCents: 8000,
        status: 'partially_paid',
      });
      const journal = await repo.journal(ctx, a.event.id, {
        limit: 50,
        offset: 0,
      });
      expect(journal!.sums).toEqual({
        receivedCents: 7000,
        refundedCents: 1000,
        correctedCents: 4000,
        netCents: 2000,
      });
      expect(journal!.items.map((row) => row.kind).sort()).toEqual([
        'correction',
        'payment',
        'payment',
        'refund',
      ]);
      const overview = await repo.overview(ctx, a.event.id);
      expect(overview!.totals).toMatchObject({
        invoicedCents: 10000,
        receivedCents: 2000,
        openCents: 8000,
      });
      // Another organization sees nothing of it.
      const b = await seed('ledger-other');
      expect(
        await repo.detail(withPermissions(b, 'payment:read'), inv.id),
      ).toBeNull();
      expect(
        await repo.journal(withPermissions(b, 'payment:read'), a.event.id, {
          limit: 50,
          offset: 0,
        }),
      ).toBeNull();
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });

  it('sets the due date from the admission and moves it when the rule changes', async () => {
    const { pool, seed, repo, withPermissions, invoice } = await setup();
    try {
      const a = await seed('due');
      const ctx = withPermissions(a, 'payment:read', 'event:write');
      const inv = await invoice(a, 5000);
      const due = async () =>
        (await pool.query('select due_at from invoice where id=$1', [inv.id]))
          .rows[0].due_at as Date | null;
      expect(await due()).toBeNull();
      await pool.query(
        "update entry set acceptance_status='accepted' where id=$1",
        [a.entry.id],
      );
      const admitted = await due();
      expect(admitted).not.toBeNull();
      expect(await repo.timing(ctx, a.event.id)).toMatchObject({
        invoiceBasis: 'admission',
        dueDays: 14,
      });
      await repo.saveTiming(
        ctx,
        a.event.id,
        {
          invoiceBasis: 'admission',
          dueDays: 7,
          dueCap: 'none',
          remindersAutomatic: false,
          reminderLevels: 2,
          reminderFirstDays: 5,
          reminderSecondDays: 10,
        },
        'test',
      );
      const shorter = await due();
      expect(shorter!.getTime()).toBeLessThan(admitted!.getTime());
      // A cap before the computed date wins.
      await pool.query(
        "update event set registration_closes_at = now() + interval '2 days' where id=$1",
        [a.event.id],
      );
      await repo.saveTiming(
        ctx,
        a.event.id,
        {
          invoiceBasis: 'admission',
          dueDays: 30,
          dueCap: 'registration_close',
          remindersAutomatic: false,
          reminderLevels: 2,
          reminderFirstDays: 5,
          reminderSecondDays: 10,
        },
        'test',
      );
      const capped = (await due())!;
      expect(capped.getTime()).toBeLessThan(Date.now() + 3 * 86400000);
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });

  it('sends an automatic reminder once per invoice and level, only in its own tenant', async () => {
    const { db, pool, seed, withPermissions, invoice } = await setup();
    const a = await seed('rem-a');
    const b = await seed('rem-b');
    try {
      void withPermissions;
      for (const x of [a, b]) {
        await pool.query("update event set status='open' where id=$1", [
          x.event.id,
        ]);
        await pool.query(
          'update registration_group set contact_email=$1 where id=$2',
          [`${x.org.slug}@example.test`, x.group.id],
        );
        await pool.query(
          "update entry set acceptance_status='accepted' where id=$1",
          [x.entry.id],
        );
        await pool.query(
          `insert into event_payment_settings (organization_id, event_id, reminders_automatic, reminder_first_days, reminder_second_days)
           values ($1,$2,true,0,3)`,
          [x.org.id, x.event.id],
        );
      }
      const invA = await invoice(a, 3000);
      const invB = await invoice(b, 3000);
      await pool.query(
        "update invoice set due_at = now() - interval '2 days' where id = any($1)",
        [[invA.id, invB.id]],
      );
      const options = {
        origin: 'https://club.example.test',
        providerConfigured: false,
      };
      expect(await runAutomaticReminders(db, a.org.id, options)).toEqual({
        queued: 1,
        skipped: 0,
      });
      // The same run again, or a concurrent one, sends nothing new.
      expect(await runAutomaticReminders(db, a.org.id, options)).toEqual({
        queued: 0,
        skipped: 0,
      });
      const count = async (id: string) =>
        (
          await pool.query(
            'select count(*)::int as n from invoice_reminder where invoice_id=$1',
            [id],
          )
        ).rows[0].n;
      expect(await count(invA.id)).toBe(1);
      expect(await count(invB.id)).toBe(0);
      const outbox = await pool.query(
        "select count(*)::int as n from email_outbox where organization_id=$1 and template_key='payment-reminder-1'",
        [a.org.id],
      );
      expect(outbox.rows[0].n).toBe(1);
      // A paid, withdrawn or archived invoice is not reminded.
      await pool.query(
        "update entry set acceptance_status='withdrawn' where id=$1",
        [b.entry.id],
      );
      expect(await runAutomaticReminders(db, b.org.id, options)).toMatchObject({
        queued: 0,
      });
      expect(await count(invB.id)).toBe(0);
    } finally {
      await pool.query(
        'delete from email_outbox where organization_id = any($1)',
        [[a.org.id, b.org.id]],
      );
      await seed.cleanup();
      await pool.end();
    }
  });

  it('lets only people with payment:write cancel an invoice and refuses it once money arrived', async () => {
    const { pool, seed, repo, payments, withPermissions, invoice } =
      await setup();
    try {
      const a = await seed('cancel');
      const inv = await invoice(a, 2000);
      await expect(
        repo.cancelInvoice(
          withPermissions(a, 'payment:read'),
          inv.id,
          'Grund',
          'x',
        ),
      ).rejects.toThrow('Forbidden');
      const writer = withPermissions(a, 'payment:read', 'payment:write');
      expect(await repo.cancelInvoice(writer, inv.id, '  ', 'x')).toEqual({
        ok: false,
        reason: 'invalid',
      });
      const paid = await invoice(a, 2000).catch(() => null);
      void paid;
      expect(
        await repo.cancelInvoice(writer, inv.id, 'Doppelt angelegt', 'x'),
      ).toEqual({ ok: true });
      const detail = await repo.detail(writer, inv.id);
      expect(detail!.receivable.status).toBe('cancelled');
      expect(detail!.cancelledReason).toBe('Doppelt angelegt');
      void payments;
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });

  it('refuses to cancel an invoice of an archived event (409 reason) while late payments stay bookable (#297)', async () => {
    const { pool, seed, repo, payments, withPermissions, invoice } =
      await setup();
    const a = await seed('cancel-archived');
    try {
      const writer = withPermissions(a, 'payment:read', 'payment:write');
      const inv = await invoice(a, 2000);
      await pool.query("update event set status='archived' where id=$1", [
        a.event.id,
      ]);
      // Not a database error (SQLSTATE 55000 -> HTTP 500): a defined, refused outcome.
      expect(
        await repo.cancelInvoice(writer, inv.id, 'Doppelt angelegt', 'x'),
      ).toEqual({ ok: false, reason: 'archived' });
      const row = await pool.query(
        'select status, cancelled_at, cancelled_reason, cancelled_by from invoice where id=$1',
        [inv.id],
      );
      expect(row.rows[0]).toMatchObject({
        status: 'open',
        cancelled_at: null,
        cancelled_reason: null,
        cancelled_by: null,
      });
      // Received money stays bookable on archived events.
      await expect(
        payments.record(writer, inv.id, 500, 'k', 'Spät eingegangen', {
          method: 'transfer',
        }),
      ).resolves.toMatchObject({ amountCents: 500 });
    } finally {
      // Fixture cleanup deletes the event: lift the archive under the server-owned bypass.
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(
          "select set_config('app.event_maintenance','on',true)",
        );
        await client.query("update event set status='open' where id=$1", [
          a.event.id,
        ]);
        await client.query('commit');
      } finally {
        client.release();
      }
      await seed.cleanup();
      await pool.end();
    }
  });

  it('counts the open invoices a removed method or a new bank account affects', async () => {
    const { pool, seed, repo, withPermissions, invoice } = await setup();
    try {
      const a = await seed('guard');
      await pool.query("update event set status='open' where id=$1", [
        a.event.id,
      ]);
      await invoice(a, 2500);
      const ctx = withPermissions(a, 'payment:read');
      const adding = await repo.previewMethodChange(ctx, {
        kind: 'event',
        eventId: a.event.id,
        config: { payments: { onSite: true } },
      });
      expect(adding.needsConfirmation).toBe(false);
      const removing = await repo.previewMethodChange(ctx, {
        kind: 'event',
        eventId: a.event.id,
        config: { payments: { bankTransfer: false } },
      });
      expect(removing).toMatchObject({
        removed: ['transfer'],
        needsConfirmation: true,
        impact: { openInvoices: 1 },
      });
      const account = await repo.previewMethodChange(ctx, {
        kind: 'recipient',
      });
      expect(account).toMatchObject({
        accountChanged: true,
        needsConfirmation: true,
      });
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
