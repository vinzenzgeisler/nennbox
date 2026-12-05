import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createRequestContext } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createOrganizationRepository } from './organization.js';
import { loadMailBranding } from './mail-branding.js';
import { events, organizationAudit } from './schema/organization.js';
import { workbasketSeed } from './workbasket-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('club postal address', () => {
  it('is saved per tenant, audited with the actor and used by mail branding', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('address-a');
      const b = await seed('address-b');
      const repository = createOrganizationRepository(db);
      const admin = createRequestContext({
        deploymentMode: 'community',
        organizationId: a.ctx.organizationId,
        subject: { issuer: 'https://id.example', subject: 'admin-1' },
        permissions: new Set(['organization:update']),
        capabilities: new Set(),
        correlationId: 'test',
      });
      const address = 'Musterstraße 1\n12345 Musterstadt';

      expect(await repository.update(admin, { address })).toMatchObject({
        address,
      });
      expect((await repository.getById(admin))?.address).toBe(address);
      // The other club never sees or receives it.
      expect((await repository.getById(b.ctx))?.address).toBeNull();
      expect(
        (await loadMailBranding(db, a.ctx.organizationId, null)).address,
      ).toBe(address);
      expect(
        (await loadMailBranding(db, b.ctx.organizationId, null)).address,
      ).toBe(undefined);

      // An event's own organizer address still wins; clearing it falls back to the club.
      await db
        .update(events)
        .set({ organizerAddress: 'Veranstalter, 1' })
        .where(eq(events.id, a.event.id));
      expect(
        (await loadMailBranding(db, a.ctx.organizationId, a.event.id)).address,
      ).toBe('Veranstalter, 1');
      await db
        .update(events)
        .set({ organizerAddress: null })
        .where(eq(events.id, a.event.id));
      expect(
        (await loadMailBranding(db, a.ctx.organizationId, a.event.id)).address,
      ).toBe(address);

      // Same value again leaves no audit entry; a change and a removal each leave one.
      await repository.update(admin, { address });
      await repository.update(admin, { address: 'Neue Straße 2\n54321 Ort' });
      await repository.update(admin, { address: null });
      const audit = await db
        .select()
        .from(organizationAudit)
        .where(eq(organizationAudit.organizationId, a.ctx.organizationId));
      const byTime = audit.sort(
        (x, y) => x.occurredAt.getTime() - y.occurredAt.getTime(),
      );
      expect(byTime.map((row) => [row.beforeValues, row.afterValues])).toEqual([
        [{ address: null }, { address }],
        [{ address }, { address: 'Neue Straße 2\n54321 Ort' }],
        [{ address: 'Neue Straße 2\n54321 Ort' }, { address: null }],
      ]);
      expect(new Set(byTime.map((row) => row.actor))).toEqual(
        new Set(['https://id.example|admin-1']),
      );
      expect(
        await db
          .select()
          .from(organizationAudit)
          .where(eq(organizationAudit.organizationId, b.ctx.organizationId)),
      ).toEqual([]);
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
