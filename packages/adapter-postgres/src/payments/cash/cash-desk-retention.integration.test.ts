import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { cashBoundaryFixture } from './cash-desk-test-fixture.js';
import {
  expireLegalPersonalData,
  retainAccountingIdentity,
} from '../../retention-accounting.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cash station retention', () => {
  const h = cashBoundaryFixture();
  const { fixture, book, links } = h;
  it('erases real opening and closing audit actors only in the selected event/tenant', async () => {
    const f = await fixture();
    const foreign = await fixture();
    await f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 0);
    const before = await h.handle.db
      .execute(sql`select * from event_payment_audit
        where event_id=${foreign.a.event.id} order by id`);
    await h.handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.event_maintenance','on',true)`,
      );
      await retainAccountingIdentity(tx, f.a.org.id, f.a.event.id);
    });
    const audits = await h.handle.db
      .execute(sql`select action,actor from event_payment_audit
        where event_id=${f.a.event.id} order by action`);
    expect(audits.rows).toEqual([
      { action: 'cash_session_closed', actor: 'retention' },
      { action: 'cash_session_opened', actor: 'retention' },
    ]);
    expect(
      (
        await h.handle.db.execute(sql`select * from event_payment_audit
        where event_id=${foreign.a.event.id} order by id`)
      ).rows,
    ).toEqual(before.rows);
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
      const result = await h.handle.db.execute<{
        id: string;
      }>(sql`insert into cash_session
        (organization_id,event_id,actor,label,opened_at)
        values (${org},${event},${actor},'Historic cashier label',
          (date_trunc('year',now() at time zone 'UTC') - ${years} * interval '1 year') at time zone 'UTC')
        returning id`);
      for (const action of ['cash_session_opened', 'cash_session_closed'])
        await h.handle.db.execute(sql`insert into event_payment_audit
        (organization_id,event_id,action,actor,details,created_at)
        values (${org},${event},${action},${actor},'{"retained":true}'::jsonb,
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
    const before = await h.handle.db.execute(
      sql`select * from cash_session where id in (${expired},${younger},${otherTenant}) order by id`,
    );
    const linkedBefore = (await links(f.session.id)).rows;
    await h.handle.db.execute(
      sql`update event set status='archived' where id=${f.a.event.id}`,
    );
    await expireLegalPersonalData(h.handle.db, f.a.org.id);
    await expireLegalPersonalData(h.handle.db, f.a.org.id);
    const after = await h.handle.db.execute(
      sql`select * from cash_session where id in (${expired},${younger},${otherTenant}) order by id`,
    );
    expect(after.rows).toEqual(
      before.rows.map((row) =>
        row.id === expired
          ? { ...row, actor: 'retention:' + expired, label: '[erased]' }
          : row,
      ),
    );
    const audits = await h.handle.db.execute<{
      actor: string;
      details: unknown;
    }>(sql`select actor,details from event_payment_audit
      where event_id in (${f.a.event.id},${foreign.a.event.id}) and details='{"retained":true}'::jsonb order by actor`);
    expect(audits.rows).toEqual([
      { actor: 'foreign-old', details: { retained: true } },
      { actor: 'foreign-old', details: { retained: true } },
      { actor: 'retention', details: { retained: true } },
      { actor: 'retention', details: { retained: true } },
      { actor: 'young', details: { retained: true } },
      { actor: 'young', details: { retained: true } },
    ]);
    expect(
      (
        await h.handle.db.execute(sql`select actor from event_payment_audit
        where event_id=${f.a.event.id} and action='cash_session_opened'
        and details->>'sessionId'=${f.session.id}`)
      ).rows,
    ).toEqual([{ actor: 'cashier' }]);
    expect((await links(f.session.id)).rows).toEqual(linkedBefore);
    expect(
      (await f.cash.list(f.ctx, f.a.event.id, 'cashier'))!.sessions.find(
        (s) => s.id === closed.id,
      ),
    ).toEqual(closed);
  });
});
