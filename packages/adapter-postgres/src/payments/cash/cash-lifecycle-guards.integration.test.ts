import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDatabase, migrate } from '../../database-service.js';
import { workbasketSeed } from '../../workbasket-test-fixture.js';
import { transitionPersistedEvent } from '../../event-lifecycle.js';
import {
  needsConfirmation,
  previewMethodChange,
} from '../payment-method-guard.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('open cash session lifecycle guards', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  async function setup() {
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const a = await seed('cash-lifecycle');
    await db.execute(
      sql`update event set status = 'completed', registration_form_config = '{"payments":{"onSite":true}}'::jsonb where id = ${a.event.id}`,
    );
    const session = (
      await db.execute<{ id: string }>(
        sql`insert into cash_session (organization_id, event_id, actor, label) values (${a.org.id}, ${a.event.id}, 'cashier', 'Kasse') returning id`,
      )
    ).rows[0]!;
    const cash = {
      close: async () => {
        await db.execute(
          sql`update cash_session set closed_at = now(), cash_cents = 0, card_cents = 0, counted_cash_cents = 0, difference_cents = 0 where id = ${session.id}`,
        );
      },
    };
    const cleanup = async () => {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance', 'on', true)`,
        );
        await tx.execute(
          sql`update event set status = 'completed' where id = ${a.event.id}`,
        );
      });
      await seed.cleanup();
      await pool.end();
    };
    return { db, a, cash, cleanup };
  }
  it('refuses archival until the open cash session is closed, without changing status or audit', async () => {
    const { db, a, cash, cleanup } = await setup();
    try {
      await expect(
        transitionPersistedEvent(
          db,
          a.org.id,
          a.event.id,
          'completed',
          'archived',
          new Date(),
          'admin',
        ),
      ).rejects.toThrow(
        'Invalid event transition: Bitte zuerst alle offenen Kassensitzungen abschließen.',
      );
      expect(
        (
          await db.execute(
            sql`select status from event where id = ${a.event.id}`,
          )
        ).rows[0],
      ).toMatchObject({ status: 'completed' });
      expect(
        (
          await db.execute(
            sql`select 1 from event_lifecycle_audit where event_id = ${a.event.id} and action = 'archived'`,
          )
        ).rows,
      ).toHaveLength(0);
      await cash.close();
      expect(
        (
          await transitionPersistedEvent(
            db,
            a.org.id,
            a.event.id,
            'completed',
            'archived',
            new Date(),
            'admin',
          )
        )?.status,
      ).toBe('archived');
    } finally {
      await cleanup();
    }
  });
  it.each([
    ['event', 'completed'],
    ['organization', 'completed'],
    ['event', 'draft'],
    ['organization', 'draft'],
  ] as const)(
    'counts only affected open sessions for %s on-site removal in %s, even without open invoices',
    async (kind, status) => {
      const { db, a, cash, cleanup } = await setup();
      try {
        await db.execute(
          sql`update event set status = ${status} where id = ${a.event.id}`,
        );
        const foreign = await previewMethodChange(db, crypto.randomUUID(), {
          kind: 'organization',
          config: { payments: { onSite: false } },
        });
        expect(foreign.impact.openCashSessions).toBe(0);
        expect(needsConfirmation(foreign)).toBe(false);
        // Organization settings apply when the event does not override onSite.
        if (kind === 'organization') {
          await db.execute(
            sql`update organization set registration_form_config = '{"payments":{"onSite":true}}'::jsonb where id = ${a.org.id}`,
          );
          await db.execute(
            sql`update event set registration_form_config = '{}'::jsonb where id = ${a.event.id}`,
          );
        }
        const change =
          kind === 'event'
            ? {
                kind,
                eventId: a.event.id,
                config: { payments: { onSite: false } },
              }
            : { kind, config: { payments: { onSite: false } } };
        const preview = await previewMethodChange(db, a.org.id, change);
        expect(preview.impact).toMatchObject({
          openInvoices: 0,
          openCashSessions: 1,
        });
        expect(needsConfirmation(preview)).toBe(true);
        const unrelated = await previewMethodChange(db, a.org.id, {
          kind: 'event',
          eventId: a.event.id,
          config: { payments: { bankTransfer: false, onSite: true } },
        });
        expect(unrelated.impact.openCashSessions).toBe(0);
        expect(needsConfirmation(unrelated)).toBe(false);
        await cash.close();
        const closed = await previewMethodChange(db, a.org.id, change);
        expect(closed.impact.openCashSessions).toBe(0);
        expect(needsConfirmation(closed)).toBe(false);
      } finally {
        await cleanup();
      }
    },
  );
});
