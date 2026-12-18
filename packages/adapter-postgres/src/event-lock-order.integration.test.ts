import { inArray, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { createEntryAdminActionsRepository } from './entry-admin-actions.js';
import { createEntryRepository } from './entry-repository.js';
import { createEventRetentionRepository } from './event-retention.js';
import { lockWritableEventOfEntry } from './guards/event-write-guard.js';
import {
  adminContext,
  memoryFixture,
} from './participants/memory/participant-memory-fixture.js';
import { organizations } from './schema/organization.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const failure = (error: unknown) => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.cause?.code ?? e?.code ?? String(error);
};

/**
 * LOCK ORDER (documented in event-write-guard.ts): event share lock first, then
 * invoice/entry/group rows. Retention takes the event first as well, so the
 * order is identical everywhere and no 40P01 cycle can form.
 */
describe.skipIf(!url)('event lock order: event first, then entries', () => {
  const setup = async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const orgs: string[] = [];
    const fixture = memoryFixture(db, orgs);
    const tenant = await fixture.tenant(`lock-${Date.now()}`);
    const registration = await fixture.registration(tenant, {
      email: `lock-${Date.now()}@example.test`,
    });
    const cleanup = async () => {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        await tx.execute(
          sql`delete from event where organization_id in (${sql.join(
            orgs.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
        await tx.delete(organizations).where(inArray(organizations.id, orgs));
      });
      await pool.end();
    };
    return { db, pool, tenant, registration, cleanup };
  };

  const retention = (
    db: Awaited<ReturnType<typeof setup>>['db'],
    org: string,
    eventId: string,
  ) =>
    createEventRetentionRepository(db, {
      now: () => new Date('2027-06-02T12:00:00Z'),
    })
      .erase(adminContext(org), eventId)
      .then(
        () => 'retention committed',
        (error: unknown) => `retention FAILED ${failure(error)}`,
      );

  it('an entry-first writer deadlocks with retention (40P01); the central guard order does not', async () => {
    const { db, tenant, registration, cleanup } = await setup();
    const entryId = registration.entry.id;
    const org = tenant.org.id;
    const eventId = tenant.past.event.id;
    try {
      // Reproduction from the review: ordinary child-first writer (entry lock, then
      // a write that makes the archive/retention trigger take the event lock).
      const childFirst = async (guarded: boolean) => {
        const writer = db
          .transaction(async (tx) => {
            if (guarded) await lockWritableEventOfEntry(tx, org, entryId);
            await tx.execute(
              sql`select id from entry where id = ${entryId} for update`,
            );
            await sleep(1500);
            await tx.execute(
              sql`update entry set orga_code = orga_code where id = ${entryId}`,
            );
          })
          .then(
            () => 'writer committed',
            (error: unknown) => `writer FAILED ${failure(error)}`,
          );
        await sleep(300);
        const erased = retention(db, org, eventId);
        return Promise.all([writer, erased]);
      };
      const unguarded = await childFirst(false);
      expect(unguarded.join(' | ')).toContain('40P01');
      // Retention is re-runnable after losing; make the event due again for the second run.
      await db.execute(
        sql`delete from event_retention_state where organization_id = ${org} and event_id = ${eventId}`,
      );
      const guarded = await childFirst(true);
      expect(guarded).toEqual(['writer committed', 'retention committed']);
    } finally {
      await cleanup();
    }
  }, 60_000);

  it('real writers take the event lock before any invoice or entry row lock', async () => {
    const { db, pool, tenant, registration, cleanup } = await setup();
    const org = tenant.org.id;
    const entryId = registration.entry.id;
    const eventId = tenant.past.event.id;
    const ctx = adminContext(org);
    const writers: Record<string, () => Promise<unknown>> = {
      'admin action (amount)': () =>
        createEntryAdminActionsRepository(db).perform(
          ctx,
          entryId,
          {
            kind: 'adjust_amount',
            amountCents: 100,
            reason: 'lock order',
            expectedVersion: 1,
          },
          'test',
        ),
      'status transition': () =>
        createEntryRepository(db).transition!(
          ctx,
          entryId,
          'verification',
          'verified',
          'unverified',
          'test',
          'lock order',
        ),
      'soft delete': () =>
        createEntryRepository(db).softDelete!(ctx, entryId, 'lock order'),
    };
    try {
      for (const [name, writer] of Object.entries(writers)) {
        // A retention-like holder owns the event (NO KEY UPDATE) ...
        const holder = await pool.connect();
        let pending: Promise<unknown> | undefined;
        try {
          await holder.query('begin');
          await holder.query(
            'select id from event where organization_id=$1 and id=$2 for no key update',
            [org, eventId],
          );
          pending = writer().catch(() => undefined);
          await sleep(500);
          // ... the writer is queued behind it and must not hold any entry/invoice row yet.
          const probe = await pool.connect();
          try {
            await probe.query('begin');
            for (const table of ['entry', 'invoice'])
              await expect(
                probe.query(
                  `select id from ${table} where organization_id=$1 for update nowait`,
                  [org],
                ),
                name,
              ).resolves.toBeDefined();
          } finally {
            await probe.query('rollback');
            probe.release();
          }
        } finally {
          await holder.query('commit');
          holder.release();
        }
        await pending;
      }
    } finally {
      await cleanup();
    }
  }, 60_000);
});
