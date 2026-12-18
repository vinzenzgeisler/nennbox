import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture } from './bank-reconciliation-fixture.js';
import { expireLegalPersonalData } from '../../retention-accounting.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const ACTIONS = [
  'bank_import',
  'bank_line_booked',
  'bank_line_ignored',
  'bank_line_reopened',
] as const;

/** The #312 re-review class: operator names in audit rows must not outlive their retention period (#314 review P2-5). */
describe.skipIf(!url)('bank audit retention after eleven years', () => {
  const h = bankFixture();
  it('anonymizes old bank audit actors, and only those of the own tenant', async () => {
    const f = await h.fixture();
    const foreign = await h.fixture();
    const db = h.handle.db;
    const seed = async (
      org: string,
      event: string,
      years: number,
      actor: string,
    ) => {
      for (const action of ACTIONS)
        await db.execute(sql`insert into event_payment_audit
          (organization_id, event_id, action, actor, details, created_at)
          values (${org}, ${event}, ${action}, ${actor}, '{"lineId":"x"}'::jsonb,
            (date_trunc('year', now() at time zone 'UTC') - ${years} * interval '1 year') at time zone 'UTC')`);
    };
    await seed(f.a.org.id, f.a.event.id, 11, 'issuer#old-clerk');
    await seed(f.a.org.id, f.a.event.id, 10, 'issuer#young-clerk');
    await seed(
      foreign.a.org.id,
      foreign.a.event.id,
      11,
      'issuer#foreign-clerk',
    );
    const actors = async (org: string) =>
      (
        await db.execute<{ actor: string; n: number }>(
          sql`select actor, count(*)::int as n from event_payment_audit
            where organization_id = ${org} and action like 'bank_%' group by actor order by actor`,
        )
      ).rows;
    const foreignBefore = await actors(foreign.a.org.id);
    await expireLegalPersonalData(db, f.a.org.id);
    await expireLegalPersonalData(db, f.a.org.id);
    expect(await actors(f.a.org.id)).toEqual([
      { actor: 'issuer#young-clerk', n: ACTIONS.length },
      { actor: 'retention', n: ACTIONS.length },
    ]);
    expect(await actors(foreign.a.org.id)).toEqual(foreignBefore);
    expect(foreignBefore).toEqual([
      { actor: 'issuer#foreign-clerk', n: ACTIONS.length },
    ]);
  });
});
