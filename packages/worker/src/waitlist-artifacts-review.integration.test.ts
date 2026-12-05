import { beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import QRCode from 'qrcode';
import { createArtifactTask } from './artifacts.js';
import { calculatePrice, createPaymentReference } from '@nennbox/core';
import { createDatabase, migrate } from '@nennbox/adapter-postgres';
import { workbasketSeed } from '../../adapter-postgres/src/workbasket-test-fixture.js';
import { entries } from '@nennbox/adapter-postgres';
import { invoices, invoicePayments } from '@nennbox/adapter-postgres';
import { createEntryConfirmationRepository } from '@nennbox/adapter-postgres';
import { createEntryExportRepository } from '@nennbox/adapter-postgres';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'waitlist artifact amounts from persisted invoices',
  () => {
    beforeAll(async () => {
      await migrate(url!);
    });
    it('distinguishes quote, collectible group amount and unpaid balance through promotion and receipt', async () => {
      const { db, pool } = await createDatabase(url!);
      const seed = workbasketSeed(db);
      try {
        const a = await seed('artifact-review');
        const snapshot = calculatePrice({
          currency: 'EUR',
          submittedAt: '2026-01-01T00:00:00Z',
          lines: [
            {
              classId: a.klass.id,
              quantity: 2,
              rule: {
                classId: a.klass.id,
                baseCents: 2100,
                additionalEntryAdjustmentCents: 0,
                earlyBirdDiscountCents: 0,
                earlyBirdDeadline: null,
              },
            },
          ],
        });
        await db
          .update(entries)
          .set({
            acceptanceStatus: 'waitlisted',
            priceSnapshot: snapshot,
            priceSnapshotVersion: '1',
          })
          .where(eq(entries.id, a.entry.id));
        await db.insert(entries).values({
          ...a.entry,
          id: crypto.randomUUID(),
          orgaCode: crypto.randomUUID(),
          acceptanceStatus: 'waitlisted',
          priceSnapshot: snapshot,
          priceSnapshotVersion: '1',
        });
        // A missing invoice must not turn a deferred quote into an exported charge.
        expect(
          (
            await createEntryExportRepository(db).listByEvent(
              a.ctx,
              a.event.id,
              {},
            )
          ).map((row) => row.priceCents),
        ).toEqual([0, 0]);
        const [invoice] = await db
          .insert(invoices)
          .values({
            organizationId: a.org.id,
            eventId: a.event.id,
            registrationGroupId: a.group.id,
            totalCents: 4200,
            currency: 'EUR',
            paymentReference: createPaymentReference(crypto.randomUUID()),
          })
          .returning();
        const confirmations = createEntryConfirmationRepository(db);
        const exports = createEntryExportRepository(db);
        const check = async (
          collectibleTotalCents: number,
          outstandingCents: number,
        ) => {
          expect(
            await confirmations.getByGroup(a.ctx, a.event.id, a.group.id),
          ).toMatchObject({
            priceSnapshot: { totalCents: 4200 },
            collectibleTotalCents,
            outstandingCents,
          });
          const qr = vi.spyOn(QRCode, 'toBuffer');
          let generated = false;
          try {
            const task = createArtifactTask({
              deploymentMode: 'cloud',
              getOrganization: async () => ({ status: 'active' }),
              jobs: {
                claim: async () => ({
                  id: a.group.id,
                  organizationId: a.org.id,
                  eventId: a.event.id,
                  kind: 'confirmation_pdf',
                  registrationGroupId: a.group.id,
                  claimToken: 'test',
                }),
                publishOutput: async (
                  _ctx: unknown,
                  _id: string,
                  _token: string,
                  upload: (id: string) => Promise<unknown>,
                ) => {
                  await upload(crypto.randomUUID());
                  generated = true;
                },
                release: async () => {},
              } as never,
              organizations: { getById: async () => a.org } as never,
              confirmations,
              exports,
              paymentRecipients: {
                get: async () => ({
                  accountName: 'Club',
                  iban: 'DE89370400440532013000',
                }),
              } as never,
              storage: {
                put: async (input: { body: Uint8Array }) => {
                  expect(
                    Buffer.from(input.body).subarray(0, 5).toString(),
                  ).toBe('%PDF-');
                  return {};
                },
              } as never,
            });
            await task(
              {
                type: 'artifact.generate',
                schemaVersion: 1,
                organizationId: a.org.id,
                correlationId: 'review',
                payload: { artifactJobId: a.group.id },
              },
              { job: { id: 'review' } },
            );
            expect(generated).toBe(true);
            if (outstandingCents === 0) expect(qr).not.toHaveBeenCalled();
            else
              expect(qr).toHaveBeenCalledWith(
                expect.stringContaining(
                  `EUR${(outstandingCents / 100).toFixed(2)}`,
                ),
                expect.anything(),
              );
          } finally {
            qr.mockRestore();
          }
          expect(
            (await exports.listByEvent(a.ctx, a.event.id, {})).map(
              (row) => row.priceCents,
            ),
          ).toEqual([collectibleTotalCents, collectibleTotalCents]);
        };
        await check(0, 0);
        await db
          .update(entries)
          .set({ acceptanceStatus: 'pending' })
          .where(eq(entries.id, a.entry.id));
        await check(2100, 2100);
        await db.insert(invoicePayments).values({
          organizationId: a.org.id,
          invoiceId: invoice!.id,
          amountCents: 1000,
          actor: 'office',
          reason: 'Partial receipt',
        });
        await check(2100, 1100);
        await db
          .update(invoices)
          .set({ status: 'cancelled' })
          .where(eq(invoices.id, invoice!.id));
        await check(2100, 0);
      } finally {
        await seed.cleanup();
        await pool.end();
      }
    });
  },
);
