import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { createCashDeskRepository } from './cash-desk.js';
import { expireLegalPersonalData } from './retention-accounting.js';
import { invoices, invoicePayments } from './schema/billing.js';
import { events } from './schema/organization.js';
import { registrationGroups } from './schema/entries.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'cash station concurrency and database boundaries',
  () => {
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

    it('serializes a same-session double click into one payment and one link', async () => {
      const f = await fixture();
      const results = await Promise.allSettled([book(f), book(f)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toMatchObject([
        { reason: { message: 'conflict' } },
      ]);
      const linked = await links(f.session.id);
      expect(linked.rows).toHaveLength(1);
      expect(linked.rows[0]).toMatchObject({ method: 'cash', amount: 10000 });
      const ledger = await handle.db.execute(sql`select id from invoice_payment
      where organization_id=${f.a.org.id} and invoice_id=${f.invoice.id}`);
      expect(ledger.rows).toHaveLength(1);
    });

    it.each(['cash', 'card'] as const)(
      'freezes the exact linked %s payments when booking races closing',
      async (method) => {
        const f = await fixture();
        const [booking, closing] = await Promise.allSettled([
          book(f, method),
          f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 10000),
        ]);
        expect(closing.status).toBe('fulfilled');
        if (closing.status !== 'fulfilled') throw closing.reason;
        const linked = (await links(f.session.id)).rows;
        const ledger = await handle.db.execute<{ id: string }>(
          sql`select id from invoice_payment where invoice_id=${f.invoice.id} order by id`,
        );
        expect(ledger.rows.map((p) => p.id)).toEqual(
          linked.map((p) => p.payment_id),
        );
        if (booking.status === 'fulfilled') {
          expect(linked.map((p) => p.payment_id)).toEqual([
            booking.value.paymentId,
          ]);
        } else {
          expect(booking.reason).toMatchObject({ message: 'closed' });
          expect(linked).toEqual([]);
        }
        const cashCents = linked
          .filter((p) => p.method === 'cash')
          .reduce((n, p) => n + p.amount, 0);
        const cardCents = linked
          .filter((p) => p.method === 'card')
          .reduce((n, p) => n + p.amount, 0);
        expect(closing.value).toMatchObject({
          cashCents,
          cardCents,
          countedCashCents: 10000,
          differenceCents: 10000 - cashCents,
        });
        expect(closing.value.closedAt).not.toBeNull();
        expect(
          await f.cash.close(
            f.ctx,
            f.a.event.id,
            f.session.id,
            'cashier',
            10000,
          ),
        ).toEqual(closing.value);
        const audits = await handle.db.execute<{
          details: unknown;
        }>(sql`select details
      from event_payment_audit where event_id=${f.a.event.id} and action='cash_session_closed'`);
        expect(audits.rows).toHaveLength(1);
        expect(audits.rows[0]!.details).toMatchObject({ cashCents, cardCents });
      },
    );

    it('rejects foreign tenant session, invoice and event IDs for book and close', async () => {
      const own = await fixture();
      const foreign = await fixture();
      await expect(
        own.cash.book(own.ctx, own.a.event.id, foreign.session.id, 'cashier', {
          invoiceId: own.invoice.id,
          method: 'cash',
          expectedOpenCents: 10000,
        }),
      ).rejects.toThrow('not_found');
      await expect(
        own.cash.close(
          own.ctx,
          own.a.event.id,
          foreign.session.id,
          'cashier',
          0,
        ),
      ).rejects.toThrow('not_found');
      await expect(
        own.cash.book(own.ctx, own.a.event.id, own.session.id, 'cashier', {
          invoiceId: foreign.invoice.id,
          method: 'cash',
          expectedOpenCents: 10000,
        }),
      ).rejects.toThrow('not_found');
      await expect(
        own.cash.book(
          own.ctx,
          foreign.a.event.id,
          foreign.session.id,
          'cashier',
          {
            invoiceId: foreign.invoice.id,
            method: 'card',
            expectedOpenCents: 10000,
          },
        ),
      ).rejects.toThrow('not_found');
      await expect(
        own.cash.close(
          own.ctx,
          foreign.a.event.id,
          foreign.session.id,
          'cashier',
          0,
        ),
      ).rejects.toThrow('not_found');
      expect((await links(own.session.id)).rows).toEqual([]);
      expect((await links(foreign.session.id)).rows).toEqual([]);
      expect(
        (await foreign.cash.list(foreign.ctx, foreign.a.event.id, 'cashier'))!
          .sessions[0]!.closedAt,
      ).toBeNull();
    });

    it('rejects a different event session and invoice even within the same tenant', async () => {
      const f = await fixture();
      const [event] = await handle.db
        .insert(events)
        .values({
          organizationId: f.a.org.id,
          slug: 'other',
          name: 'Other',
          startsOn: '2030-07-01',
          endsOn: '2030-07-01',
          registrationFormConfig: { payments: { onSite: true } },
        })
        .returning();
      const [group] = await handle.db
        .insert(registrationGroups)
        .values({
          organizationId: f.a.org.id,
          eventId: event!.id,
          personId: f.a.person.id,
        })
        .returning();
      const [invoice] = await handle.db
        .insert(invoices)
        .values({
          organizationId: f.a.org.id,
          eventId: event!.id,
          registrationGroupId: group!.id,
          totalCents: 10000,
          currency: 'EUR',
          paymentReference: crypto.randomUUID(),
        })
        .returning();
      const other = await f.cash.open(
        f.ctx,
        event!.id,
        'cashier',
        'Other till',
      );
      for (const [eventId, sessionId, invoiceId] of [
        [f.a.event.id, f.session.id, invoice!.id],
        [f.a.event.id, other.id, f.invoice.id],
        [event!.id, f.session.id, invoice!.id],
      ]) {
        await expect(
          f.cash.book(f.ctx, eventId!, sessionId!, 'cashier', {
            invoiceId: invoiceId!,
            method: 'cash',
            expectedOpenCents: 10000,
          }),
        ).rejects.toThrow('not_found');
      }
      await expect(
        f.cash.close(f.ctx, f.a.event.id, other.id, 'cashier', 0),
      ).rejects.toThrow('not_found');
      await expect(
        f.cash.close(f.ctx, event!.id, f.session.id, 'cashier', 0),
      ).rejects.toThrow('not_found');
      expect((await links(f.session.id)).rows).toEqual([]);
      expect((await links(other.id)).rows).toEqual([]);
    });

    it('rejects link UPDATE and DELETE, including after closing', async () => {
      const f = await fixture();
      await book(f);
      for (const close of [false, true]) {
        if (close)
          await f.cash.close(
            f.ctx,
            f.a.event.id,
            f.session.id,
            'cashier',
            10000,
          );
        for (const statement of [
          sql`update cash_session_payment set session_id=session_id where session_id=${f.session.id}`,
          sql`delete from cash_session_payment where session_id=${f.session.id}`,
        ]) {
          await expect(handle.db.execute(statement)).rejects.toMatchObject({
            cause: { message: 'cash booking links are immutable' },
          });
        }
      }
      expect((await links(f.session.id)).rows).toHaveLength(1);
    });

    it('rejects link INSERT after close and for transfer or reversal ledger rows', async () => {
      const f = await fixture();
      const [cash, transfer] = await handle.db
        .insert(invoicePayments)
        .values([
          {
            organizationId: f.a.org.id,
            invoiceId: f.invoice.id,
            amountCents: 1000,
            actor: 'cashier',
            reason: 'Cash',
            method: 'cash',
          },
          {
            organizationId: f.a.org.id,
            invoiceId: f.invoice.id,
            amountCents: 1000,
            actor: 'cashier',
            reason: 'Transfer',
            method: 'transfer',
          },
        ])
        .returning();
      const [reversal] = await handle.db
        .insert(invoicePayments)
        .values({
          organizationId: f.a.org.id,
          invoiceId: f.invoice.id,
          amountCents: -1000,
          reversesPaymentId: cash!.id,
          actor: 'cashier',
          reason: 'Correction',
          method: 'cash',
        })
        .returning();
      const insert = (paymentId: string) =>
        handle.db.execute(sql`insert into cash_session_payment
      (organization_id,event_id,session_id,payment_id)
      values (${f.a.org.id},${f.a.event.id},${f.session.id},${paymentId})`);
      for (const invalid of [transfer!, reversal!]) {
        await expect(insert(invalid.id)).rejects.toMatchObject({
          cause: { message: 'invalid cash booking' },
        });
      }
      await f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 0);
      // This is a new, otherwise valid positive cash row: rejection is not a PK conflict.
      await expect(insert(cash!.id)).rejects.toMatchObject({
        cause: { message: 'invalid cash booking' },
      });
      expect((await links(f.session.id)).rows).toEqual([]);
    });

    it('allows closing after onSite is disabled but forbids opening or booking', async () => {
      const f = await fixture();
      await book(f);
      await handle.db.execute(sql`update event set registration_form_config =
      '{"payments":{"onSite":false}}'::jsonb where id=${f.a.event.id}`);
      await expect(
        f.cash.open(f.ctx, f.a.event.id, 'other', 'New till'),
      ).rejects.toThrow('disabled');
      await expect(book(f, 'card')).rejects.toThrow('disabled');
      const closed = await f.cash.close(
        f.ctx,
        f.a.event.id,
        f.session.id,
        'cashier',
        9500,
      );
      expect(closed).toMatchObject({
        cashCents: 10000,
        countedCashCents: 9500,
        differenceCents: -500,
      });
      expect(closed.closedAt).not.toBeNull();
      await expect(
        f.cash.open(f.ctx, f.a.event.id, 'cashier', 'Reopen'),
      ).rejects.toThrow('disabled');
    });

    it('expires only 11-year cash identities/audit actors, preserving snapshots, links and younger/foreign rows', async () => {
      const f = await fixture();
      const foreign = await fixture();
      await book(f);
      const closed = await f.cash.close(
        f.ctx,
        f.a.event.id,
        f.session.id,
        'cashier',
        9900,
      );
      // Historical sessions must be seeded at INSERT: opened_at is immutable.
      const historical = async (
        org: string,
        event: string,
        years: number,
        actor: string,
      ) => {
        const result = await handle.db.execute<{
          id: string;
        }>(sql`insert into cash_session
        (organization_id,event_id,actor,label,opened_at)
        values (${org},${event},${actor},'Historic cashier label',
          (date_trunc('year',now() at time zone 'UTC') - ${years} * interval '1 year') at time zone 'UTC')
        returning id`);
        await handle.db.execute(sql`insert into event_payment_audit
        (organization_id,event_id,action,actor,details,created_at)
        values (${org},${event},'cash_session_closed',${actor},'{"retained":true}'::jsonb,
          (date_trunc('year',now() at time zone 'UTC') - ${years} * interval '1 year') at time zone 'UTC')`);
        return result.rows[0]!.id;
      };
      const expired = await historical(f.a.org.id, f.a.event.id, 11, 'old');
      const younger = await historical(f.a.org.id, f.a.event.id, 10, 'young');
      const otherTenant = await historical(
        foreign.a.org.id,
        foreign.a.event.id,
        11,
        'foreign-old',
      );
      await f.cash.close(f.ctx, f.a.event.id, expired, 'old', 123);
      await f.cash.close(f.ctx, f.a.event.id, younger, 'young', 0);
      await foreign.cash.close(
        foreign.ctx,
        foreign.a.event.id,
        otherTenant,
        'foreign-old',
        0,
      );
      const before = await handle.db.execute(
        sql`select * from cash_session where id in (${expired},${younger},${otherTenant}) order by id`,
      );
      const linkedBefore = (await links(f.session.id)).rows;
      await handle.db.execute(
        sql`update event set status='archived' where id=${f.a.event.id}`,
      );
      await expireLegalPersonalData(handle.db, f.a.org.id);
      await expireLegalPersonalData(handle.db, f.a.org.id);
      const after = await handle.db.execute(
        sql`select * from cash_session where id in (${expired},${younger},${otherTenant}) order by id`,
      );
      expect(after.rows).toEqual(
        before.rows.map((row) =>
          row.id === expired
            ? { ...row, actor: 'retention:' + expired, label: '[erased]' }
            : row,
        ),
      );
      const audits = await handle.db.execute<{
        actor: string;
        details: unknown;
      }>(sql`select actor,details from event_payment_audit
      where event_id in (${f.a.event.id},${foreign.a.event.id}) and details='{"retained":true}'::jsonb order by actor`);
      expect(audits.rows).toEqual([
        { actor: 'foreign-old', details: { retained: true } },
        { actor: 'retention', details: { retained: true } },
        { actor: 'young', details: { retained: true } },
      ]);
      expect((await links(f.session.id)).rows).toEqual(linkedBefore);
      expect(
        (await f.cash.list(f.ctx, f.a.event.id, 'cashier'))!.sessions.find(
          (s) => s.id === closed.id,
        ),
      ).toEqual(closed);
    });
  },
);
