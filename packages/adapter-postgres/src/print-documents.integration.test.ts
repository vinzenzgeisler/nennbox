import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  permissionsForRole,
  defaultPrintDocumentSettings,
} from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createPrintDocumentRepository } from './print-documents.js';
import { createEntryRepository } from './entry-repository.js';
import { createEntryExportRepository } from './entry-repositories.js';
import { artifactJobs } from './artifact-job-schema.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { entries } from './schema/entries.js';
import { events } from './schema/organization.js';
import { entryPassengers } from './schema/passengers.js';
import { eventPrintSettings } from './schema/print-documents.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('print documents PostgreSQL integration', () => {
  it('isolates settings, print projections and waiver writes by tenant/event and shares list filters', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('print-a');
      a.ctx = { ...a.ctx, permissions: permissionsForRole('office') };
      const b = await seed('print-b');
      b.ctx = { ...b.ctx, permissions: permissionsForRole('office') };
      const repo = createPrintDocumentRepository(db);

      for (const kind of ['waiver_pdf', 'stamp_card_pdf'] as const) {
        const [job] = await db
          .insert(artifactJobs)
          .values({
            organizationId: a.org.id,
            eventId: a.event.id,
            kind,
            idempotencyKey: crypto.randomUUID(),
          })
          .returning();
        expect(job).toMatchObject({ kind, status: 'queued' });
      }
      expect(await repo.getSettings(a.ctx, a.event.id)).toEqual(
        defaultPrintDocumentSettings(),
      );
      expect(await repo.getSettings(b.ctx, a.event.id)).toBeNull();
      expect(await repo.getSettings(a.ctx, crypto.randomUUID())).toBeNull();
      const settings = {
        waiverText: 'For {verein} / {veranstaltung}',
        stations: ['technical'],
        fields: ['driver', 'orgaCode'],
      };
      expect(await repo.saveSettings(b.ctx, a.event.id, settings)).toBe(false);
      expect(await repo.saveSettings(a.ctx, a.event.id, settings)).toBe(true);
      expect(await repo.getSettings(a.ctx, a.event.id)).toEqual({
        ...settings,
        waiverMode: 'on_site',
      });
      expect(await repo.getSettings(b.ctx, b.event.id)).toEqual(
        defaultPrintDocumentSettings(),
      );
      await repo.saveSettings(a.ctx, a.event.id, {
        ...settings,
        waiverText: 'Changed',
      });
      expect((await repo.getSettings(a.ctx, a.event.id))?.waiverText).toBe(
        'Changed',
      );
      await expect(
        repo.saveSettings(a.ctx, a.event.id, {
          ...settings,
          stations: ['unknown'],
        }),
      ).rejects.toThrow('Invalid print settings');

      await db
        .update(entries)
        .set({ assignedStartNumber: '17' })
        .where(eq(entries.id, a.entry.id));
      await db.insert(entryPassengers).values({
        organizationId: a.org.id,
        eventId: a.event.id,
        entryId: a.entry.id,
        firstName: 'Alex',
        lastName: 'Passenger',
        dateOfBirth: '2001-02-03',
        source: 'admin',
        createdBy: 'test',
      });
      const expected = {
        entryId: a.entry.id,
        driverName: 'Erika Test',
        codriverName: 'Alex Passenger',
        driverBirthDate: '2000-01-01',
        codriverBirthDate: '2001-02-03',
        vehicle: 'Test Car',
        className: 'Open',
        startNumber: '17',
        orgaCode: a.entry.orgaCode,
      };
      expect(await repo.listEntries(a.ctx, a.event.id, {})).toEqual([expected]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, {
          entryIds: [a.entry.id, b.entry.id],
        }),
      ).toEqual([expected]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { entryIds: [] }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { entryIds: [b.entry.id] }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { acceptedOnly: true }),
      ).toEqual([]);

      expect((await repo.listEntries(b.ctx, b.event.id, {}))[0]).toMatchObject({
        codriverName: null,
        codriverBirthDate: null,
        startNumber: null,
      });
      expect(await repo.listEntries(b.ctx, a.event.id, {})).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { entryId: b.entry.id }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, {
          entryId: a.entry.id,
          classId: a.klass.id,
          acceptanceStatus: 'pending',
          verificationStatus: 'unverified',
          paymentStatus: 'not_required',
          search: 'Erika Car 17',
          waiverReceived: false,
        }),
      ).toEqual([expected]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { search: '%' }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { classId: b.klass.id }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, {
          acceptanceStatus: 'accepted',
        }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, {
          verificationStatus: 'verified',
        }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { paymentStatus: 'paid' }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { missingDocuments: true }),
      ).toEqual([]);
      expect(await repo.markWaiver(b.ctx, a.event.id, a.entry.id, true)).toBe(
        false,
      );
      expect(await repo.markWaiver(a.ctx, b.event.id, a.entry.id, true)).toBe(
        false,
      );
      expect(await repo.markWaiver(a.ctx, a.event.id, a.entry.id, true)).toBe(
        true,
      );
      expect(
        await repo.listEntries(a.ctx, a.event.id, { waiverReceived: false }),
      ).toEqual([]);
      expect(
        await repo.listEntries(a.ctx, a.event.id, { waiverReceived: true }),
      ).toEqual([expected]);
      const read = createEntryRepository(db);
      expect((await read.getById(a.ctx, a.entry.id))?.waiverReceived).toBe(
        true,
      );
      const query = {
        eventId: a.event.id,
        page: 1,
        pageSize: 20,
        sort: 'createdAt' as const,
        direction: 'asc' as const,
      };
      expect(
        (await read.listAdmin!(a.ctx, { ...query, waiverReceived: false }))
          .total,
      ).toBe(0);
      expect(
        (await read.listAdmin!(a.ctx, { ...query, waiverReceived: true }))
          .items[0]?.waiverReceived,
      ).toBe(true);
      expect(
        await createEntryExportRepository(db).listByEvent(a.ctx, a.event.id, {
          waiverReceived: false,
        }),
      ).toEqual([]);
      expect(await repo.markWaiver(a.ctx, a.event.id, a.entry.id, false)).toBe(
        true,
      );
      expect((await read.getById(a.ctx, a.entry.id))?.waiverReceived).toBe(
        false,
      );
      const revision = (
        await pool.query(
          "INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason) VALUES($1,$2,42,$3,'test','print category') RETURNING id",
          [
            a.org.id,
            a.event.id,
            JSON.stringify({
              version: 1,
              statuses: [
                {
                  id: 'admitted-custom',
                  key: 'admitted-custom',
                  category: 'accepted',
                  labels: { de: 'Zugelassen', en: 'Accepted' },
                },
                {
                  id: 'accepted',
                  key: 'accepted',
                  category: 'pending',
                  labels: { de: 'Offen', en: 'Pending' },
                },
              ],
              transitions: [],
            }),
          ],
        )
      ).rows[0].id;
      await db
        .update(entries)
        .set({
          workflowRevisionId: revision,
          acceptanceStatus: 'admitted-custom',
        })
        .where(eq(entries.id, a.entry.id));
      expect(
        await repo.listEntries(a.ctx, a.event.id, { acceptedOnly: true }),
      ).toEqual([expected]);
      await db
        .update(entries)
        .set({ acceptanceStatus: 'accepted' })
        .where(eq(entries.id, a.entry.id));
      expect(
        await repo.listEntries(a.ctx, a.event.id, { acceptedOnly: true }),
      ).toEqual([]);
      await db
        .update(entries)
        .set({ deletedAt: new Date(), deletionReason: 'test' })
        .where(eq(entries.id, a.entry.id));
      expect(await repo.listEntries(a.ctx, a.event.id, {})).toEqual([]);
      expect(await repo.markWaiver(a.ctx, a.event.id, a.entry.id, true)).toBe(
        false,
      );
      await db
        .delete(events)
        .where(
          and(eq(events.organizationId, a.org.id), eq(events.id, a.event.id)),
        );
      expect(
        await db
          .select()
          .from(eventPrintSettings)
          .where(eq(eventPrintSettings.eventId, a.event.id)),
      ).toEqual([]);
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  }, 60000);
});
