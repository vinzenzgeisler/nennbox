import { describe, expect, it } from 'vitest';
import { cashBoundaryFixture } from './cash-desk-test-fixture.js';
import { events } from '../../schema/organization.js';
import { registrationGroups } from '../../schema/entries.js';
import { invoices } from '../../schema/billing.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cash station tenants', () => {
  const h = cashBoundaryFixture();
  const { fixture, links } = h;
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
      own.cash.close(own.ctx, own.a.event.id, foreign.session.id, 'cashier', 0),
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
    const [event] = await h.handle.db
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
    const [group] = await h.handle.db
      .insert(registrationGroups)
      .values({
        organizationId: f.a.org.id,
        eventId: event!.id,
        personId: f.a.person.id,
      })
      .returning();
    const [invoice] = await h.handle.db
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
    const other = await f.cash.open(f.ctx, event!.id, 'cashier', 'Other till');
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
});
