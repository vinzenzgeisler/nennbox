import { describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { ArchivedEventError } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { createEventRepository } from './events.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { events, organizations } from './schema/organization.js';
import { people, vehicles } from './schema/entries.js';
import { entryDataAuditEvents } from './schema/entry-audit.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('archive identity mutation serialization', () => {
  it('blocks identity-only and unshared vehicle edits, including an archive committed while a writer waits', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const a = await seed('archive-identity');
    const b = await seed('archive-foreign');
    const ctx = {
      ...a.ctx,
      permissions: new Set(['entry:read', 'entry:write']),
    };
    const detail = createEntryDetailRepository(db);
    try {
      let unlock!: () => void;
      let locked!: () => void;
      const barrier = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const release = new Promise<void>((resolve) => {
        unlock = resolve;
      });
      const archiving = db.transaction(async (tx) => {
        await tx
          .update(events)
          .set({ status: 'archived' })
          .where(eq(events.id, a.event.id));
        locked();
        await release;
      });
      await barrier;
      const pending = detail.updateDriver(
        ctx,
        a.entry.id,
        { firstName: 'Forbidden' },
        'test',
      );
      // Attach rejection handling before releasing the competing transaction.
      const rejected =
        expect(pending).rejects.toBeInstanceOf(ArchivedEventError);
      unlock();
      await archiving;
      await rejected;
      await expect(
        detail.updateVehicle(
          ctx,
          a.entry.id,
          { registration: 'ARCHIVE-CHANGED' },
          'test',
        ),
      ).rejects.toThrow('read-only');
      await expect(
        detail.updateDriver(
          ctx,
          a.entry.id,
          { firstName: 'Forbidden' },
          'test',
        ),
      ).rejects.toThrow('read-only');
      expect(
        (await db.select().from(people).where(eq(people.id, a.person.id)))[0]!
          .firstName,
      ).toBe('Erika');
      expect(
        (
          await db.select().from(vehicles).where(eq(vehicles.id, a.vehicle.id))
        )[0]!.registration,
      ).toBeNull();
      expect(
        await db
          .select()
          .from(entryDataAuditEvents)
          .where(eq(entryDataAuditEvents.entryId, a.entry.id)),
      ).toHaveLength(0);
      expect(
        await detail.updateDriver(
          { ...ctx, organizationId: b.ctx.organizationId },
          a.entry.id,
          { firstName: 'Foreign' },
          'test',
        ),
      ).toBe('not_found');
      const repo = createEventRepository(db);
      for (const [kind, id] of [
        ['event', a.event.id],
        ['entry', a.entry.id],
      ] as const) {
        expect(await repo.getMutationEvent!(ctx, { kind, id })).toEqual({
          status: 'archived',
        });
        expect(await repo.getMutationEvent!(b.ctx, { kind, id })).toBeNull();
      }
    } finally {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const org of [a.org.id, b.org.id]) {
          await tx.delete(events).where(and(eq(events.organizationId, org)));
          await tx.delete(organizations).where(eq(organizations.id, org));
        }
      });
      await pool.end();
    }
  });

  // Tables whose rows are deliberately writable after archival: delivery queues,
  // derived artifacts/caches and the retention/archive bookkeeping itself.
  const writableAfterArchive = new Set([
    'artifact_job',
    'artifact_job_audit',
    'email_outbox',
    'event_lifecycle_audit',
    'event_retention_correspondence',
    'event_retention_object',
    'event_retention_state',
    'retention_accounting_identity',
    'workbasket_cache',
    'workbasket_invalidation',
    // Accounting continues on archived events (late provider payments, refunds).
    'invoice_payment',
    'invoice_payment_audit_event',
    // Bank statement lines are accounting workpapers: late transfers must stay reconcilable (#287).
    'bank_statement_import',
    'bank_statement_line',
    // Journal export audits must remain writable after archival.
    'event_payment_audit',
    'payment_checkout_session',
    'payment_provider_event',
    'payment_refund_intent',
    'payment_refund_reservation',
  ]);

  it('guards every event-owned table except the documented bookkeeping set', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    try {
      const { rows } = await db.execute<{ table_name: string }>(sql`
        SELECT DISTINCT c.table_name
        FROM information_schema.columns c
        JOIN information_schema.tables t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
          AND t.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public'
          AND c.column_name IN ('event_id','entry_id','registration_group_id',
            'invoice_id','payment_id','campaign_id','passenger_id')
          AND NOT EXISTS (
            SELECT 1 FROM pg_trigger g
            WHERE g.tgrelid = (quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass
              AND g.tgname LIKE 'archive_read_only%')
        ORDER BY 1`);
      const unguarded = rows
        .map((r) => r.table_name)
        .filter((name) => !writableAfterArchive.has(name));
      expect(unguarded).toEqual([]);
      const { rows: stale } = await db.execute<{ table_name: string }>(sql`
        SELECT tgrelid::regclass::text AS table_name FROM pg_trigger
        WHERE tgname LIKE 'archive_read_only%' AND NOT tgisinternal
          AND tgrelid::regclass::text IN (${sql.join(
            [...writableAfterArchive].map((t) => sql`${t}`),
            sql`, `,
          )})`);
      expect(stale).toEqual([]);
      const { rows: identity } = await db.execute<{ table_name: string }>(sql`
        SELECT tgrelid::regclass::text AS table_name FROM pg_trigger
        WHERE tgname LIKE 'archive_read_only%' AND tgrelid::regclass::text IN ('person','vehicle')
        ORDER BY 1`);
      expect(identity.map((r) => r.table_name)).toEqual(['person', 'vehicle']);
    } finally {
      await pool.end();
    }
  });

  it('rejects operational and indirect writes on archives but allows live events, new identities and maintenance', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const a = await seed('archive-ops');
    const live = await seed('archive-live');
    const rejects = async (statement: ReturnType<typeof sql>) => {
      const error = await db.execute(statement).then(
        () => undefined,
        (e: unknown) => e as { cause?: { code?: string; message?: string } },
      );
      expect(error, 'statement unexpectedly succeeded').toBeDefined();
      expect(error!.cause?.code).toBe('55000');
      expect(error!.cause?.message).toContain('read-only');
    };
    try {
      // Written while live: allowed everywhere.
      await db.execute(sql`INSERT INTO message_template (organization_id, event_id, name, subject, text_body)
        VALUES (${a.org.id}, ${a.event.id}, 'T', 'S', 'B')`);
      await db.execute(sql`INSERT INTO message_template (organization_id, event_id, name, subject, text_body)
        VALUES (${live.org.id}, ${live.event.id}, 'T', 'S', 'B')`);
      await db.execute(sql`INSERT INTO start_number_range (organization_id, event_id, range_from, range_to)
        VALUES (${a.org.id}, ${a.event.id}, 1, 10)`);
      await db.execute(
        sql`UPDATE event SET status = 'archived' WHERE id = ${a.event.id}`,
      );

      await rejects(
        sql`UPDATE message_template SET name = 'X' WHERE event_id = ${a.event.id}`,
      );
      await rejects(
        sql`DELETE FROM message_template WHERE event_id = ${a.event.id}`,
      );
      await rejects(sql`INSERT INTO message_template (organization_id, event_id, name, subject, text_body)
        VALUES (${a.org.id}, ${a.event.id}, 'N', 'S', 'B')`);
      await rejects(
        sql`UPDATE start_number_range SET range_to = 20 WHERE event_id = ${a.event.id}`,
      );
      await rejects(sql`INSERT INTO start_number_range (organization_id, event_id, range_from, range_to)
        VALUES (${a.org.id}, ${a.event.id}, 50, 60)`);

      // The shared identities used by an archived entry are read-only too,
      // while unrelated/new identities (registration flow) remain writable.
      await rejects(
        sql`UPDATE person SET first_name = 'Changed' WHERE id = ${a.person.id}`,
      );
      await rejects(sql`DELETE FROM person WHERE id = ${a.person.id}`);
      await rejects(
        sql`UPDATE vehicle SET registration = 'CHANGED' WHERE id = ${a.vehicle.id}`,
      );
      await rejects(sql`DELETE FROM vehicle WHERE id = ${a.vehicle.id}`);
      const { rows: fresh } = await db.execute<{ id: string }>(sql`
        INSERT INTO person (organization_id, first_name, last_name, date_of_birth)
        VALUES (${a.org.id}, 'New', 'Identity', '2000-01-01') RETURNING id`);
      await db.execute(
        sql`UPDATE person SET first_name = 'Edited' WHERE id = ${fresh[0]!.id}`,
      );
      // An unchanged refresh of an archived source is a no-op, not a mutation.
      await db.execute(
        sql`UPDATE person SET first_name = first_name WHERE id = ${a.person.id}`,
      );

      // Live events in other organisations are unaffected.
      await db.execute(
        sql`UPDATE message_template SET name = 'X' WHERE event_id = ${live.event.id}`,
      );
      await db.execute(
        sql`UPDATE person SET first_name = 'Live' WHERE id = ${live.person.id}`,
      );

      // Server-owned maintenance bypass.
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        await tx.execute(
          sql`DELETE FROM message_template WHERE event_id = ${a.event.id}`,
        );
        await tx.execute(
          sql`DELETE FROM start_number_range WHERE event_id = ${a.event.id}`,
        );
      });
    } finally {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const org of [a.org.id, live.org.id]) {
          await tx.delete(events).where(eq(events.organizationId, org));
          await tx.delete(organizations).where(eq(organizations.id, org));
        }
      });
      await pool.end();
    }
  });
});
