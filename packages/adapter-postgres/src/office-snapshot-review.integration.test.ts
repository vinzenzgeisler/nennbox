import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { calculatePrice } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { entries } from './schema/entries.js';
import { invoices, eventClassPricingRules } from './schema/billing.js';
import { eventClasses } from './schema/organization.js';
import { createEntryAdminActionsRepository } from './entry-admin-actions.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('office invoice snapshot regression', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  it.each(
    (['adjust_amount', 'change_class'] as const).flatMap((kind) =>
      [false, true].map((deletedWaiting) => ({ kind, deletedWaiting })),
    ),
  )(
    'uses the new active snapshot for $kind despite a deleted smaller UUID (waiting=$deletedWaiting)',
    async ({ kind, deletedWaiting }) => {
      const { db, pool } = await createDatabase(url!);
      const seed = workbasketSeed(db);
      try {
        const a = await seed('snapshot-review');
        const snapshot = calculatePrice({
          currency: 'EUR',
          submittedAt: '2026-01-01T00:00:00Z',
          lines: [
            {
              classId: a.klass.id,
              quantity: 2,
              rule: {
                classId: a.klass.id,
                baseCents: 4000,
                additionalEntryAdjustmentCents: 0,
                earlyBirdDiscountCents: 0,
                earlyBirdDeadline: null,
              },
            },
          ],
        });
        await db
          .update(entries)
          .set({ priceSnapshot: snapshot, priceSnapshotVersion: '1' })
          .where(eq(entries.id, a.entry.id));
        await db.insert(entries).values({
          ...a.entry,
          id: '00000000-0000-4000-8000-000000000001',
          orgaCode: crypto.randomUUID(),
          acceptanceStatus: deletedWaiting ? 'waitlisted' : 'pending',
          deletedAt: new Date(),
          deletionReason: 'Duplicate',
          priceSnapshot: snapshot,
          priceSnapshotVersion: '1',
        });
        const [invoice] = await db
          .insert(invoices)
          .values({
            organizationId: a.org.id,
            eventId: a.event.id,
            registrationGroupId: a.group.id,
            totalCents: 8000,
            currency: 'EUR',
            paymentReference: crypto.randomUUID(),
          })
          .returning();
        const [target] = await db
          .insert(eventClasses)
          .values({
            organizationId: a.org.id,
            eventId: a.event.id,
            code: 'TARGET',
            name: 'Target',
            vehicleType: 'car',
          })
          .returning();
        await db.insert(eventClassPricingRules).values({
          organizationId: a.org.id,
          eventId: a.event.id,
          classId: target!.id,
          baseCents: 4500,
        });
        const result = await createEntryAdminActionsRepository(db).perform(
          a.ctx,
          a.entry.id,
          kind === 'adjust_amount'
            ? {
                kind,
                amountCents: 4500,
                reason: 'Correction',
                expectedVersion: 1,
              }
            : { kind, classId: target!.id, reason: 'Move', expectedVersion: 1 },
          'office',
        );
        expect(result).toEqual({ status: 'updated' });
        expect(
          (
            await db.select().from(invoices).where(eq(invoices.id, invoice!.id))
          )[0]!.totalCents,
        ).toBe(4500);
      } finally {
        await seed.cleanup();
        await pool.end();
      }
    },
  );
});
