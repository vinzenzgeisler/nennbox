import { expect } from 'vitest';
import { sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';

export async function assertDuplicatePairSecurity(
  db: Database,
  own: RequestContext,
  foreign: RequestContext,
  eventId: string,
  left: string,
  right: string,
) {
  const role = 'pair_rls_' + crypto.randomUUID().replaceAll('-', '');
  await db.transaction(async (tx) => {
    await tx.execute(sql`CREATE ROLE ${sql.identifier(role)}`);
    await tx.execute(
      sql`GRANT SELECT, INSERT ON dismissed_duplicate_pair TO ${sql.identifier(role)}`,
    );
    await tx.execute(sql`SET LOCAL ROLE ${sql.identifier(role)}`);
    await tx.execute(
      sql`SELECT set_config('app.organization_id',${own.organizationId},true)`,
    );
    expect(
      (await tx.execute(sql`SELECT * FROM dismissed_duplicate_pair`)).rows,
    ).toHaveLength(1);
    await tx.execute(
      sql`SELECT set_config('app.organization_id',${foreign.organizationId},true)`,
    );
    expect(
      (await tx.execute(sql`SELECT * FROM dismissed_duplicate_pair`)).rows,
    ).toHaveLength(0);
    await expect(
      tx.transaction(async (child) => {
        await child.execute(
          sql`INSERT INTO dismissed_duplicate_pair(organization_id,event_id,left_entry_id,right_entry_id,actor) VALUES(${own.organizationId},${eventId},${[left, right].sort()[0]},${[left, right].sort()[1]},'foreign-role')`,
        );
      }),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    await tx.execute(sql`RESET ROLE`);
    await tx.execute(
      sql`REVOKE SELECT, INSERT ON dismissed_duplicate_pair FROM ${sql.identifier(role)}`,
    );
    await tx.execute(sql`DROP ROLE ${sql.identifier(role)}`);
  });
  const signals = await db.execute(
    sql`SELECT 1 FROM workbasket_invalidation WHERE organization_id=${own.organizationId} AND event_id=${eventId}`,
  );
  expect(signals.rows.length).toBeGreaterThan(0);
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        sql`UPDATE event SET status='archived' WHERE organization_id=${own.organizationId} AND id=${eventId}`,
      );
      await expect(
        tx.transaction(async (child) => {
          await child.execute(
            sql`DELETE FROM dismissed_duplicate_pair WHERE organization_id=${own.organizationId} AND event_id=${eventId}`,
          );
        }),
      ).rejects.toMatchObject({ cause: { code: '55000' } });
      throw new Error('rollback archive probe');
    }),
  ).rejects.toThrow('rollback archive probe');
}
