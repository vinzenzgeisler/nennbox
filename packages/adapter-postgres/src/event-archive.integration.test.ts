import { describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  organizationId,
  transitionEvent,
  updateEvent,
  deleteEvent,
  type RequestContext,
} from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createEventRepository } from './events.js';
import { events, organizations, eventClasses } from './schema/organization.js';
import { people, registrationGroups } from './schema/entries.js';
import { invoices } from './schema/billing.js';
import { eventLifecycleAudit } from './schema/event-lifecycle-audit.js';
import { emailOutbox } from './index.js';
import { eraseGroupHealthData } from './participants/access/erase-group-health.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('archive and hard-deletion safety', () => {
  it('audits terminal transitions; enforces read-only data, typed deletion and accounting hold within the tenant', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const orgs: string[] = [];
    try {
      for (let i = 0; i < 2; i++) {
        const [o] = await db
          .insert(organizations)
          .values({
            slug: 'archive-' + crypto.randomUUID(),
            name: 'Archive',
            timezone: 'Europe/Berlin',
            locale: 'de',
          })
          .returning();
        orgs.push(o!.id);
      }
      const ctx: RequestContext = {
        deploymentMode: 'community',
        organizationId: organizationId(orgs[0]!),
        permissions: new Set(['event:write', 'event:read', 'role:admin']),
        capabilities: new Set(),
        correlationId: 'archive',
      };
      const repository = createEventRepository(db);
      const deps = { events: repository };
      const event = await repository.create!(ctx, {
        slug: 'test',
        name: 'Testevent',
        startsOn: '2020-01-01',
        endsOn: '2020-01-02',
      });
      await db
        .update(events)
        .set({ status: 'closed' })
        .where(eq(events.id, event.id));
      await transitionEvent(ctx, event.id, 'completed', new Date(), deps);
      await transitionEvent(ctx, event.id, 'archived', new Date(), deps);
      expect((await repository.getById(ctx, event.id))?.status).toBe(
        'archived',
      );
      await expect(
        updateEvent(ctx, event.id, { name: 'Changed' }, deps),
      ).rejects.toThrow('read-only');
      await expect(
        db.insert(eventClasses).values({
          organizationId: ctx.organizationId,
          eventId: event.id,
          name: 'GT',
          code: 'GT',
          vehicleType: 'car',
        }),
      ).rejects.toThrow();
      await expect(deleteEvent(ctx, event.id, 'wrong', deps)).rejects.toThrow(
        'confirmation',
      );
      const other = { ...ctx, organizationId: organizationId(orgs[1]!) };
      expect(await deleteEvent(other, event.id, 'Testevent', deps)).toBe(false);
      const attachment = crypto.randomUUID();
      await db.insert(emailOutbox).values({
        organizationId: ctx.organizationId,
        eventId: event.id,
        templateKey: 'registration-resume',
        templateVersion: 1,
        locale: 'de',
        recipient: 'private@example.test',
        idempotencyKey: crypto.randomUUID(),
        attachmentRefs: [
          {
            objectId: attachment,
            filename: 'document.pdf',
          },
        ],
      });
      expect(await deleteEvent(ctx, event.id, 'Testevent', deps)).toBe(true);
      expect(
        await db
          .select()
          .from(emailOutbox)
          .where(eq(emailOutbox.eventId, event.id)),
      ).toHaveLength(0);
      expect(
        (
          await db.execute(
            sql`select object_id from registration_upload_cleanup where organization_id = ${ctx.organizationId} and object_id = ${attachment}`,
          )
        ).rows,
      ).toHaveLength(1);

      const evidence = await db
        .select()
        .from(eventLifecycleAudit)
        .where(eq(eventLifecycleAudit.eventId, event.id));
      expect(evidence.map((x) => x.action)).toEqual([
        'completed',
        'archived',
        'deleted',
      ]);
      expect(evidence.every((x) => /^[a-f0-9]{64}$/.test(x.actor))).toBe(true);
      const held = await repository.create!(ctx, {
        slug: 'accounting',
        name: 'Accounting',
        startsOn: '2020-01-01',
        endsOn: '2020-01-02',
      });
      const [person] = await db
        .insert(people)
        .values({
          organizationId: ctx.organizationId,
          firstName: 'Private',
          lastName: 'Driver',
        })
        .returning();
      const [group] = await db
        .insert(registrationGroups)
        .values({
          organizationId: ctx.organizationId,
          eventId: held.id,
          personId: person!.id,
          bloodGroup: 'A+',
        })
        .returning();
      await db.insert(invoices).values({
        organizationId: ctx.organizationId,
        eventId: held.id,
        registrationGroupId: group!.id,
        totalCents: 1000,
        currency: 'EUR',
        paymentReference: 'test-' + crypto.randomUUID(),
      });
      await expect(
        deleteEvent(ctx, held.id, 'Accounting', deps),
      ).rejects.toThrow('Accounting records');
      await db
        .update(events)
        .set({ status: 'archived' })
        .where(eq(events.id, held.id));
      await expect(
        db
          .update(registrationGroups)
          .set({ phone: '123' })
          .where(eq(registrationGroups.id, group!.id)),
      ).rejects.toThrow();
      await db.transaction((tx) =>
        eraseGroupHealthData(tx, ctx.organizationId, group!.id),
      );
      const [redacted] = await db
        .select()
        .from(registrationGroups)
        .where(eq(registrationGroups.id, group!.id));
      expect(redacted!.bloodGroup).toBeNull();
      const future = await repository.create!(ctx, {
        slug: 'future',
        name: 'Future',
        startsOn: '2090-01-01',
        endsOn: '2090-01-02',
      });
      await db
        .update(events)
        .set({ status: 'closed' })
        .where(eq(events.id, future.id));
      await expect(
        transitionEvent(ctx, future.id, 'completed', new Date(), deps),
      ).rejects.toThrow('erst nach');
    } finally {
      // System cleanup also uses the explicit maintenance boundary.
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const id of orgs) {
          await tx
            .delete(emailOutbox)
            .where(eq(emailOutbox.organizationId, id));
          await tx.delete(events).where(eq(events.organizationId, id));
          await tx.delete(organizations).where(eq(organizations.id, id));
        }
      });
      await pool.end();
    }
  });
});
