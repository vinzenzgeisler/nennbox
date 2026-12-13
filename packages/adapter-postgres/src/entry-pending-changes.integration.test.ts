import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { createEntryReadMethods } from './entry-read-methods.js';
import { seedPaths } from './entry-status-path-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

describe.skipIf(!url)('entry list pending change approvals', () => {
  it('filters before pagination, counts entries once, scopes event/tenant and drops decided requests', async () => {
    const { db, pool } = await createDatabase(url!);
    cleanups.push(() => pool.end());
    const a = await seedPaths(db, pool, 'approval-list-a', { max: 10 });
    cleanups.push(() => a.cleanup());
    const b = await seedPaths(db, pool, 'approval-list-b', { max: 10 });
    cleanups.push(() => b.cleanup());
    const ids = await Promise.all([
      a.addEntry('pending'),
      a.addEntry('pending'),
      a.addEntry('ok-1'),
    ]);
    const foreign = await b.addEntry('pending');
    for (const [seed, id, fields] of [
      [a, ids[0]!, ['model', 'make']],
      [a, ids[2]!, ['model']],
      [b, foreign, ['model']],
    ] as const) {
      for (const field of fields)
        await pool.query(
          'INSERT INTO entry_change_request(organization_id,event_id,entry_id,field_key,old_value,new_value,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [
            seed.org.id,
            seed.event.id,
            id,
            field,
            JSON.stringify('Old'),
            JSON.stringify('New'),
            'test',
          ],
        );
    }
    const read = createEntryReadMethods(db);
    const query = {
      eventId: a.event.id,
      pendingChanges: true,
      page: 1,
      pageSize: 1,
      sort: 'createdAt',
      direction: 'asc',
    } as const;
    const first = await read.listAdmin(a.ctx, query);
    expect(first.total).toBe(2);
    expect(first.items.map((row) => row.id)).toEqual([ids[0]]);
    expect(first.items[0]?.pendingChangeSummary).toEqual([
      expect.objectContaining({
        fieldKey: 'model',
        requestedAt: expect.any(String),
      }),
      expect.objectContaining({
        fieldKey: 'make',
        requestedAt: expect.any(String),
      }),
    ]);
    expect(JSON.stringify(first.items[0]?.pendingChangeSummary)).not.toContain(
      'New',
    );
    const second = await read.listAdmin(a.ctx, { ...query, page: 2 });
    expect(second.total).toBe(2);
    expect(second.items.map((row) => row.id)).toEqual([ids[2]]);
    expect((await read.listAdmin(b.ctx, query)).total).toBe(0);
    expect(
      (await read.listAdmin(a.ctx, { ...query, acceptanceStatus: 'pending' }))
        .total,
    ).toBe(1);
    await pool.query(
      "UPDATE entry_change_request SET status='rejected',decided_at=now(),decision_reason='Test' WHERE entry_id=$1",
      [ids[0]],
    );
    const remaining = await read.listAdmin(a.ctx, query);
    expect(remaining.total).toBe(1);
    expect(remaining.items.map((row) => row.id)).toEqual([ids[2]]);
    const unfiltered = {
      eventId: a.event.id,
      page: 1,
      pageSize: 10,
      sort: 'createdAt',
      direction: 'asc',
    } as const;
    expect(
      (await read.listAdmin(a.ctx, { ...unfiltered, pageSize: 10 })).total,
    ).toBe(3);
  });
});
