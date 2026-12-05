import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createEventRepository } from './events.js';
import { createRegistrationFormConfigRepository } from './registration-settings.js';
import { events, organizations } from './schema/organization.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('event lifecycle persistence', () => {
  it('closes elapsed windows within the organization, keeps no-deadline legacy events open, and preserves explicit manual reopening', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const orgs: string[] = [];
    try {
      for (let index = 0; index < 2; index++) {
        const [row] = await db
          .insert(organizations)
          .values({
            slug: 'lifecycle-' + crypto.randomUUID(),
            name: 'Test',
            timezone: 'Europe/Berlin',
            locale: 'de',
          })
          .returning();
        orgs.push(row!.id);
      }
      const ctx = createRequestContext({
        deploymentMode: 'community',
        organizationId: organizationId(orgs[0]!),
        permissions: new Set(['event:read', 'event:write']),
        capabilities: new Set(),
        correlationId: 'lifecycle',
      });
      const repository = createEventRepository(db);
      const deadline = new Date('2020-01-01T10:00:00Z');
      const [expired, legacy, foreign] = await db
        .insert(events)
        .values([
          {
            organizationId: orgs[0]!,
            slug: 'expired',
            name: 'Expired',
            startsOn: '2030-01-01',
            endsOn: '2030-01-02',
            status: 'open',
            registrationClosesAt: deadline,
          },
          {
            organizationId: orgs[0]!,
            slug: 'legacy',
            name: 'Legacy',
            startsOn: '2030-01-01',
            endsOn: '2030-01-02',
            status: 'open',
          },
          {
            organizationId: orgs[1]!,
            slug: 'foreign',
            name: 'Foreign',
            startsOn: '2030-01-01',
            endsOn: '2030-01-02',
            status: 'open',
            registrationClosesAt: deadline,
          },
        ])
        .returning();
      expect(
        await repository.getPublicBySlug!(ctx, 'expired', deadline),
      ).toBeNull();
      expect(
        await repository.getPublicBySlug!(
          ctx,
          'expired',
          new Date(deadline.getTime() - 1),
        ),
      ).not.toBeNull();
      expect((await repository.getById(ctx, expired!.id))?.status).toBe(
        'closed',
      );
      expect((await repository.getById(ctx, expired!.id))?.closedAt).toBe(
        deadline.toISOString(),
      );
      expect((await repository.getById(ctx, legacy!.id))?.status).toBe('open');
      expect(await repository.getById(ctx, foreign!.id)).toBeNull();
      const [untouched] = await db
        .select()
        .from(events)
        .where(eq(events.id, foreign!.id));
      expect(untouched!.status).toBe('open');
      // A stale preflight saw a future deadline; a concurrent edit moves it
      // to the cutoff. The transition must recheck the persisted row atomically.
      await repository.update!(ctx, expired!.id, {
        registrationClosesAt: new Date(Date.now() + 60_000).toISOString(),
      });
      expect((await repository.getById(ctx, expired!.id))?.status).toBe(
        'closed',
      );
      await repository.update!(ctx, expired!.id, {
        registrationClosesAt: deadline.toISOString(),
      });
      expect(
        await repository.transition!(
          ctx,
          expired!.id,
          'closed',
          'open',
          new Date(),
        ),
      ).toBeNull();
      // Even a stale application timestamp must not reopen an expired window.
      expect(
        await repository.transition!(
          ctx,
          expired!.id,
          'closed',
          'open',
          new Date('2019-01-01'),
        ),
      ).toBeNull();
      await repository.update!(ctx, expired!.id, {
        registrationClosesAt: null,
      });
      expect(
        (
          await repository.transition!(
            ctx,
            expired!.id,
            'closed',
            'open',
            new Date(),
          )
        )?.status,
      ).toBe('open');
      await repository.transition!(
        ctx,
        expired!.id,
        'open',
        'closed',
        new Date(),
      );
      expect(
        await repository.transition!(
          ctx,
          expired!.id,
          'closed',
          'completed',
          new Date(),
        ),
      ).toBeNull();
      await repository.update!(ctx, expired!.id, {
        startsOn: '2020-01-01',
        endsOn: '2020-01-02',
      });
      const completed = await repository.transition!(
        ctx,
        expired!.id,
        'closed',
        'completed',
        new Date(),
      );
      expect(completed?.status).toBe('completed');
      expect(completed?.archivedAt).toBeNull();
      expect(
        await repository.transition!(
          ctx,
          expired!.id,
          'closed',
          'open',
          new Date(),
        ),
      ).toBeNull();
      const configs = createRegistrationFormConfigRepository(db);
      expect(await configs.getEvent(ctx, legacy!.id)).toEqual({});
      expect(await configs.getEvent(ctx, foreign!.id)).toBeNull();
    } finally {
      for (const id of orgs) {
        await db.delete(events).where(eq(events.organizationId, id));
        await db.delete(organizations).where(eq(organizations.id, id));
      }
      await pool.end();
    }
  });
});
