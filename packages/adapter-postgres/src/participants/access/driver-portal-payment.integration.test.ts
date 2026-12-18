import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { workbasketSeed } from '../../workbasket-test-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { invoices, invoicePayments } from '../../schema/billing.js';
import { registrationGroups } from '../../schema/entries.js';
import { driverPortalSessions } from '../../schema/driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('portal receipt ownership', () => {
  it('excludes another group invoice and another tenant and rejects expired/revoked/erasure credentials', async () => {
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('portal-receipt-own');
      const b = await seed('portal-receipt-foreign');
      const [otherGroup] = await db
        .insert(registrationGroups)
        .values({
          organizationId: a.org.id,
          eventId: a.event.id,
          personId: a.person.id,
        })
        .returning();
      const addPayment = async (org: string, event: string, group: string) => {
        const [invoice] = await db
          .insert(invoices)
          .values({
            organizationId: org,
            eventId: event,
            registrationGroupId: group,
            totalCents: 5000,
            currency: 'EUR',
            paymentReference: crypto.randomUUID(),
          })
          .returning();
        const [payment] = await db
          .insert(invoicePayments)
          .values({
            organizationId: org,
            invoiceId: invoice!.id,
            amountCents: 5000,
            method: 'cash',
            actor: 'private-actor',
            reason: 'private-office-reason',
          })
          .returning();
        return payment!;
      };
      const own = await addPayment(a.org.id, a.event.id, a.group.id);
      await addPayment(a.org.id, a.event.id, otherGroup!.id);
      await addPayment(b.org.id, b.event.id, b.group.id);
      const token = 'a'.repeat(43);
      await db.insert(driverPortalSessions).values({
        organizationId: a.org.id,
        eventId: a.event.id,
        registrationGroupId: a.group.id,
        tokenHash: hashPersonalLinkToken(token),
        expiresAt: new Date(Date.now() + 3600000),
      });
      const repo = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      const result = await repo.paymentReceipts(a.ctx, token);
      expect(result).toHaveLength(1);
      expect(result![0]).toMatchObject({
        id: own.id,
        amountCents: 5000,
        currency: 'EUR',
      });
      expect(result![0]).not.toHaveProperty('actor');
      expect(result![0]).not.toHaveProperty('reason');
      expect(await repo.paymentReceipts(b.ctx, token)).toBeNull();
      expect(await repo.paymentReceipts(a.ctx, 'b'.repeat(43))).toBeNull();
      await pool.query(
        'UPDATE driver_portal_session SET revoked_at=now() WHERE organization_id=$1',
        [a.org.id],
      );
      expect(await repo.paymentReceipts(a.ctx, token)).toBeNull();
      await pool.query(
        "UPDATE driver_portal_session SET revoked_at=null,expires_at=now()-interval '1 second' WHERE organization_id=$1",
        [a.org.id],
      );
      expect(await repo.paymentReceipts(a.ctx, token)).toBeNull();
      await pool.query(
        "UPDATE driver_portal_session SET expires_at=now()+interval '1 hour',health_erasure_only=true WHERE organization_id=$1",
        [a.org.id],
      );
      expect(await repo.paymentReceipts(a.ctx, token)).toBeNull();
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
