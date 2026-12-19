import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './index.js';
import { createEventRetentionRepository } from './event-retention.js';
import { createWorkbasketRepository } from './workbasket.js';
import {
  adminContext,
  memoryFixture,
} from './participants/memory/participant-memory-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('retention projection effect inventory', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    handle = await createDatabase(url!);
  }, 60_000);
  afterAll(async () => {
    if (!handle) return;
    try {
      for (const org of orgs) {
        await handle.db.execute(
          sql`delete from event where organization_id = ${org}`,
        );
        await handle.db.execute(
          sql`delete from organization where id = ${org}`,
        );
      }
    } finally {
      await handle.pool.end();
    }
  });

  it('purges persisted names from every tenant text/JSON column without any subsequent reader', async () => {
    const f = memoryFixture(handle.db, orgs);
    const t = await f.tenant('projection-effect');
    const name = 'PrivacyCanary' + crypto.randomUUID().replaceAll('-', '');
    const r = await f.registration(t, {
      email: 'canary@example.test',
      firstName: name,
    });
    await handle.db.execute(
      sql`update vehicle set displacement_cc = 2100 where id = ${r.vehicle.id}`,
    );
    await handle.db.execute(
      sql`update event_class set max_displacement_cc = 2000 where id = ${t.past.eventClass.id}`,
    );
    const ctx = adminContext(t.org.id);
    const tasks = await createWorkbasketRepository(handle.db).tasks(
      ctx,
      t.past.event.id,
    );
    expect(JSON.stringify(tasks)).toContain(name);
    // Enumerate the actual schema, including JSON projections, not just known source fields.
    const columns = await handle.db.execute<{
      table_name: string;
      column_name: string;
    }>(sql`
      select c.table_name,c.column_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
        and c.data_type in ('text','character varying','character','json','jsonb')
        and exists(select 1 from information_schema.columns tenant
          where tenant.table_schema = c.table_schema and tenant.table_name = c.table_name
            and tenant.column_name = 'organization_id')
      order by c.table_name,c.column_name`);
    const inventory = async () => {
      const hits: string[] = [];
      for (const col of columns.rows) {
        const result = await handle.db
          .execute(sql`select 1 from ${sql.identifier(col.table_name)}
          where organization_id = ${t.org.id} and ${sql.identifier(col.column_name)}::text like ${'%' + name + '%'} limit 1`);
        if (result.rowCount) hits.push(col.table_name + '.' + col.column_name);
      }
      return hits;
    };
    const before = await inventory();
    expect(before).toContain('workbasket_cache.tasks');
    expect(before).toContain('person.first_name');
    const repo = createEventRetentionRepository(handle.db, {
      now: () => new Date('2027-06-02T12:00:00Z'),
    });
    const preview = await repo.preview(ctx, t.past.event.id);
    expect(await inventory()).toEqual(before); // preview has no write effect
    expect(await repo.erase(ctx, t.past.event.id)).toEqual(preview);
    // No workbasket reader is allowed between erasure and inspection.
    expect(await inventory()).toEqual([]);
  });
});
