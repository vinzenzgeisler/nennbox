import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { workflowVariants } from './workflow-variants-config.js';
import {
  fee,
  variantFixture,
  type VariantDatabase,
  type VariantFixture,
} from './workflow-variants-fixture.js';
import {
  assertVariant,
  assertWaiver,
  type Checkpoint,
} from './workflow-variants-invariants.js';
import { payVariant, refundVariant } from './workflow-variants-payments.js';
import { migrateVariant } from './workflow-variants-migration.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('workflow variant quality gate (#498)', () => {
  let handle: VariantDatabase;
  beforeAll(async () => {
    handle = await createDatabase(url!);
  });
  afterAll(async () => {
    await handle?.pool.end();
  });

  it.each(workflowVariants)(
    '$id',
    async (variant) => {
      const f = await variantFixture(handle, variant);
      const checkpoint: Checkpoint = { entries: 0, seats: 0, money: new Map() };
      const check = () => assertVariant(f, checkpoint);
      const admit = async (entryId: string, fromWaitlist = false) => {
        if (variant.preselection && !fromWaitlist) {
          // The configured selection step must actually be taken.
          await expect(f.move(entryId, 'admitted')).rejects.toThrow();
          await check();
          await f.move(entryId, 'review');
          await check();
        }
        await f.move(entryId, 'admitted');
        await check();
        if (variant.custom) {
          await f.move(entryId, 'confirmed');
          await check();
        }
      };
      const offer = async (id: string, expected: boolean) => {
        const row = await f.row(id);
        expect(row.status).toBe('waiting');
        expect(row.offered !== null).toBe(expected);
      };
      try {
        await check();
        const first = await f.submit();
        checkpoint.entries = 1;
        checkpoint.seats = 1;
        await check();
        await assertWaiver(f, first.entryId);
        for (const days of [0, 30]) {
          await f.pool.query(
            "UPDATE event SET starts_on=(now() AT TIME ZONE 'Europe/Berlin')::date + $1::int, ends_on=(now() AT TIME ZONE 'Europe/Berlin')::date + $1::int WHERE id=$2",
            [days, f.event.id],
          );
          await assertWaiver(f, first.entryId, days === 0);
          await check();
        }
        let receipt: Awaited<ReturnType<typeof payVariant>> | undefined;
        if (variant.timing === 'before') {
          receipt = await payVariant(f, first.invoiceId);
          checkpoint.money.set(first.invoiceId, { received: fee, refunded: 0 });
          await check();
        }
        await admit(first.entryId);
        if (variant.timing === 'after') {
          receipt = await payVariant(f, first.invoiceId);
          checkpoint.money.set(first.invoiceId, { received: fee, refunded: 0 });
          await check();
        }
        let second: Awaited<ReturnType<VariantFixture['submit']>>;
        let third: Awaited<ReturnType<VariantFixture['submit']>>;
        if (variant.waitlist) {
          second = await f.submit();
          checkpoint.entries++;
          await check();
          third = await f.submit();
          checkpoint.entries++;
          await check();
          expect([
            second.response.entries[0]!.waitlistPosition,
            third.response.entries[0]!.waitlistPosition,
          ]).toEqual([1, 2]);
          await offer(second.entryId, false);
          await offer(third.entryId, false);
        } else {
          const before = await check();
          await expect(f.submit()).rejects.toMatchObject({
            reason: 'waitlist-unavailable',
          });
          expect(await check()).toEqual(before);
        }
        await f.move(first.entryId, 'withdrawn');
        checkpoint.seats = variant.waitlist ? 1 : 0;
        await check();
        if (variant.waitlist) {
          await offer(second!.entryId, true);
          await offer(third!.entryId, false);
        }
        await refundVariant(f, first.invoiceId, receipt!);
        checkpoint.money.set(first.invoiceId, { received: fee, refunded: fee });
        await check();
        if (!variant.waitlist) {
          second = await f.submit();
          checkpoint.entries++;
          checkpoint.seats = 1;
          await check();
        }
        await admit(second!.entryId, variant.waitlist);
        // Cover rejection where configured, withdrawal otherwise. Both release
        // the seat and make the next FIFO offer without charging waiting entries.
        await f.move(
          second!.entryId,
          variant.rejection ? 'declined' : 'withdrawn',
        );
        checkpoint.seats = variant.waitlist ? 1 : 0;
        await check();
        if (variant.waitlist) {
          await offer(third!.entryId, true);
        } else {
          third = await f.submit();
          checkpoint.entries++;
          checkpoint.seats = 1;
          await check();
        }
        await admit(third!.entryId, variant.waitlist);
        await migrateVariant(f, third!.entryId, checkpoint);
        await check();
        await assertWaiver(f, third!.entryId);
        // New payment and refund still work after four confirmed revisions.
        const continued = await payVariant(f, third!.invoiceId);
        checkpoint.money.set(third!.invoiceId, { received: fee, refunded: 0 });
        await check();
        await f.move(third!.entryId, 'withdrawn');
        checkpoint.seats = 0;
        await check();
        await refundVariant(f, third!.invoiceId, continued);
        checkpoint.money.set(third!.invoiceId, {
          received: fee,
          refunded: fee,
        });
        await check();
        const number = (
          await f.pool.query(
            'SELECT assigned_start_number AS number FROM entry WHERE id=$1',
            [first.entryId],
          )
        ).rows[0].number as string;
        expect(
          await f.service.checkRequestedStartNumber(f.ctx, f.slug, number),
        ).toEqual({ available: true });
        const next = await f.submit();
        checkpoint.entries++;
        checkpoint.seats = 1;
        await check();
        expect(
          (
            await f.pool.query(
              'SELECT assigned_start_number AS number FROM entry WHERE id=$1',
              [next.entryId],
            )
          ).rows[0].number,
        ).toBe(number);
        expect(
          await f.service.checkRequestedStartNumber(f.ctx, f.slug, number),
        ).toEqual({ available: false });
        expect(
          (await f.workflows.getPinnedForEntry(f.ctx, next.entryId))?.id,
        ).toBe((await f.workflows.getEffective(f.ctx, f.event.id))?.id);
      } finally {
        await f.cleanup();
      }
    },
    30_000,
  );
});
