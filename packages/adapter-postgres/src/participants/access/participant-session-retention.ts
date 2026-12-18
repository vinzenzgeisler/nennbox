import { sql } from 'drizzle-orm';
import type { Database } from '../../database.js';
import { enableArchiveSystemOp } from '../../guards/archive-system-op.js';

/** Advance past every inspected hint, not just deleted sessions. Busy parents
 * must not hide a later free group behind a full skipped window.
 */
export async function cleanupParticipantSessions(
  db: Database,
  org: string,
  cutoff: Date,
  batchSize: number,
) {
  const size = await db.execute<{ count: string }>(sql`
    select count(*)::text as count from driver_portal_session
    where organization_id = ${org} and expires_at <= ${cutoff}`);
  // Fixed initial work budget: concurrent backdated inserts cannot prolong a run
  // indefinitely. The extra window preserves the terminal empty-batch check.
  const maxWindows = Math.ceil(Number(size.rows[0]!.count) / batchSize) + 1;
  let after: { id: string; expires_at: string } | undefined;
  for (let window = 0; window < maxWindows; window++) {
    const cursor = after
      ? sql`and (expires_at, id) > (${after.expires_at}::timestamptz, ${after.id}::uuid)`
      : sql``;
    const next = await db.transaction(async (tx) => {
      await enableArchiveSystemOp(tx);
      // Session cascades touch pending changes and codes. Claim parents in the
      // confirmation order event → group → session before any child locks.
      // MATERIALIZED fixes this order even if PostgreSQL inlines CTEs.
      const result = await tx.execute<{ id: string; expires_at: string }>(sql`
        with hints as materialized (
          select id, event_id, registration_group_id, expires_at from driver_portal_session
          where organization_id = ${org} and expires_at <= ${cutoff} ${cursor}
          order by expires_at, id limit ${batchSize}
        ), locked_events as materialized (
          select e.id from event e
          where e.organization_id = ${org} and e.id in (select event_id from hints)
          order by e.id for share skip locked
        ), locked_groups as materialized (
          select g.id from registration_group g
          where g.organization_id = ${org}
            and g.event_id in (select id from locked_events)
            and g.id in (select registration_group_id from hints)
          order by g.id for update skip locked
        ), candidates as materialized (
          select s.id from driver_portal_session s
          where s.organization_id = ${org} and s.expires_at <= ${cutoff}
            and s.id in (select id from hints)
            and s.registration_group_id in (select id from locked_groups)
          order by s.expires_at, s.id for update skip locked
        ), deleted as (
          delete from driver_portal_session where organization_id = ${org}
            and id in (select id from candidates) returning id
        )
        select id, expires_at::text from hints
        order by hints.expires_at desc, hints.id desc limit 1`);
      // Keep PostgreSQL's timestamp precision: JS Date would truncate the key to
      // milliseconds, potentially revisiting skipped microsecond-valued hints.
      return result.rows[0];
    });
    if (!next) break;
    after = next;
  }
}
