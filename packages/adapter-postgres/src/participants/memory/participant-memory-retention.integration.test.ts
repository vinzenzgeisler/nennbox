import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  defaultParticipantMemoryRetention,
  participantMemoryConsentTerms,
} from '@nennbox/core';
import {
  createDatabase,
  createEventRetentionRepository,
  createParticipantMemoryCleanup,
  events,
  migrate,
  organizations,
  participantMemoryConsents,
  participantMemoryDocuments,
  participantMemoryPassengers,
  participantMemoryProfiles,
  participantMemoryVehicles,
} from '../../index.js';
import { deletePersistedEvent } from '../../event-delete.js';
import {
  adminContext,
  memoryFixture,
  publicContext,
} from './participant-memory-fixture.js';
import { eraseGroupHealthData } from '../access/erase-group-health.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'independent participant memory purpose at event erasure',
  () => {
    let handle: Awaited<ReturnType<typeof createDatabase>>;
    const orgs: string[] = [];
    const email = 'owner@example.test';
    beforeAll(async () => {
      await migrate(url!);
      handle = await createDatabase(url!);
    }, 60_000);
    afterAll(async () => {
      if (!handle) return;
      for (const id of orgs) {
        await handle.db.delete(events).where(eq(events.organizationId, id));
        await handle.db.execute(
          sql`delete from event_retention_object where organization_id = ${id}`,
        );
        await handle.db.execute(
          sql`delete from registration_upload_cleanup where organization_id = ${id}`,
        );
        await handle.db.delete(organizations).where(eq(organizations.id, id));
      }
      await handle.pool.end();
    });
    const setup = async (name: string) => {
      const fx = memoryFixture(handle.db, orgs);
      const t = await fx.tenant(name);
      const reg = await fx.registration(t, { email, passenger: true });
      const doc = await fx.document(t, reg.entry.id, '2035-01-01');
      const memory = fx.repository();
      const ctx = publicContext(t.org.id);
      const identity = { organizationId: t.org.id, email };
      await memory.configure(adminContext(t.org.id), { enabled: true });
      expect(
        await memory.grantConsent(
          ctx,
          identity,
          participantMemoryConsentTerms.version,
        ),
      ).toBe(true);
      // Simulate older persisted copies, including the third-party pointer.
      await handle.db
        .update(participantMemoryProfiles)
        .set({
          bloodGroup: 'A+',
          emergencyContactName: 'Third party',
          emergencyContactPhone: 'private',
        })
        .where(eq(participantMemoryProfiles.organizationId, t.org.id));
      await handle.db.insert(participantMemoryPassengers).values({
        organizationId: t.org.id,
        email,
        firstName: 'Pat',
        lastName: 'Third party',
        passengerEmail: 'third@example.test',
      });
      return { fx, t, reg, doc, memory, ctx, identity };
    };
    const rows = async (org: string) => ({
      profiles: await handle.db
        .select()
        .from(participantMemoryProfiles)
        .where(eq(participantMemoryProfiles.organizationId, org)),
      vehicles: await handle.db
        .select()
        .from(participantMemoryVehicles)
        .where(eq(participantMemoryVehicles.organizationId, org)),
      passengers: await handle.db
        .select()
        .from(participantMemoryPassengers)
        .where(eq(participantMemoryPassengers.organizationId, org)),
      documents: await handle.db
        .select()
        .from(participantMemoryDocuments)
        .where(eq(participantMemoryDocuments.organizationId, org)),
    });
    const erase = (org: string, eventId: string, date: string) =>
      createEventRetentionRepository(handle.db, {
        now: () => new Date(date),
      }).erase(publicContext(org), eventId);

    it('health phase never retains health or unconsented third parties, but preserves own non-health consent', async () => {
      const { t } = await setup('Health');
      await erase(t.org.id, t.past.event.id, '2026-06-16T12:00:00Z');
      const stored = await rows(t.org.id);
      expect(stored.profiles[0]).toMatchObject({
        firstName: 'Alex',
        licenseNumber: 'DMSB-998877',
        bloodGroup: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
      });
      expect(stored.passengers).toEqual([]);
      expect(stored.vehicles).toHaveLength(1);
      expect(stored.documents).toHaveLength(1);
    });

    it('personal phase preserves an independent own snapshot and valid document even after lookup destruction', async () => {
      const { t, memory, ctx, identity } = await setup('Personal');
      await erase(t.org.id, t.past.event.id, '2027-06-02T12:00:00Z');
      const stored = await rows(t.org.id);
      expect(stored.profiles[0]).toMatchObject({
        firstName: 'Alex',
        bloodGroup: null,
      });
      expect(stored.passengers).toEqual([]);
      expect(stored.documents).toHaveLength(1);
      const view = await memory.view(ctx, identity, t.next.event.slug);
      expect(view?.offer?.driver).toContainEqual({
        key: 'firstName',
        preview: 'Alex',
      });
      expect(view?.offer?.documents).toHaveLength(1);
    });

    it('invalid/old consent purges every event-derived copy and releases document cleanup; foreign org untouched', async () => {
      const local = await setup('NoConsent');
      const foreign = await setup('Foreign');
      await handle.db
        .update(participantMemoryConsents)
        .set({ wordingVersion: 'obsolete' })
        .where(eq(participantMemoryConsents.organizationId, local.t.org.id));
      const before = await rows(foreign.t.org.id);
      await erase(
        local.t.org.id,
        local.t.past.event.id,
        '2027-06-02T12:00:00Z',
      );
      expect(await rows(local.t.org.id)).toEqual({
        profiles: [],
        vehicles: [],
        passengers: [],
        documents: [],
      });
      expect(await rows(foreign.t.org.id)).toEqual(before);
      const objects = await createEventRetentionRepository(
        handle.db,
      ).claimObjects(local.ctx);
      expect(objects.map((x) => x.objectId)).toContain(local.doc.objectId);
    });

    it('hard deletion captures lineage first, preserving consented own memory and purging unconsented copies', async () => {
      for (const consented of [true, false]) {
        const { t } = await setup('Hard' + consented);
        if (!consented)
          await handle.db
            .update(participantMemoryConsents)
            .set({ wordingVersion: 'obsolete' })
            .where(eq(participantMemoryConsents.organizationId, t.org.id));
        expect(
          await deletePersistedEvent(
            handle.db,
            adminContext(t.org.id),
            t.past.event.id,
            t.past.event.name,
          ),
        ).toBe(true);
        const stored = await rows(t.org.id);
        expect(stored.profiles).toHaveLength(consented ? 1 : 0);
        expect(stored.documents).toHaveLength(consented ? 1 : 0);
        expect(stored.vehicles).toHaveLength(consented ? 1 : 0);
        expect(stored.passengers).toHaveLength(0);
      }
    });

    it('old-event erasure cannot overwrite newer own sources or mistake a shared contact for the person', async () => {
      const { fx, t, memory, ctx, identity } = await setup('Newer');
      await fx.registration(t, {
        email,
        event: 'next',
        licenseNumber: 'NEW-LICENCE',
        make: 'New vehicle',
        vin: 'NEWVIN',
      });
      // Another person uses the same group contact; their fields never belong to the consenting owner.
      await fx.registration(t, {
        email,
        firstName: 'Child',
        personEmail: 'child@example.test',
        licenseNumber: 'CHILD-PRIVATE',
      });
      await memory.grantConsent(
        ctx,
        identity,
        participantMemoryConsentTerms.version,
      );
      await erase(t.org.id, t.past.event.id, '2027-06-02T12:00:00Z');
      const stored = await rows(t.org.id);
      expect(stored.profiles[0]).toMatchObject({
        firstName: 'Alex',
        licenseNumber: 'NEW-LICENCE',
      });
      expect(JSON.stringify(stored)).not.toContain('CHILD-PRIVATE');
      expect(stored.vehicles.some((x) => x.make === 'New vehicle')).toBe(true);
    });

    it('direct group health erasure shares reconciliation and rolls back source and copies atomically', async () => {
      const { t, reg } = await setup('Atomic');
      const before = await rows(t.org.id);
      await expect(
        handle.db.transaction(async (tx) => {
          await eraseGroupHealthData(tx, t.org.id, reg.group.id);
          throw new Error('injected failure');
        }),
      ).rejects.toThrow('injected failure');
      expect(await rows(t.org.id)).toEqual(before);
      await handle.db.transaction((tx) =>
        eraseGroupHealthData(tx, t.org.id, reg.group.id),
      );
      expect((await rows(t.org.id)).profiles[0]?.bloodGroup).toBeNull();
    });

    it('inactivity is mandatory, is not the age of an individual source, and expires all copies together', async () => {
      const { t, memory, ctx, identity } = await setup('Inactivity');
      await memory.configure(adminContext(t.org.id), { retentionDays: 365 });
      await handle.db
        .update(participantMemoryProfiles)
        .set({ capturedAt: sql`now() - interval '1000 days'` })
        .where(eq(participantMemoryProfiles.organizationId, t.org.id));
      expect(
        (await memory.view(ctx, identity, t.next.event.slug))?.offer,
      ).not.toBeNull();
      await expect(
        memory.configure(adminContext(t.org.id), { retentionDays: 0 }),
      ).rejects.toThrow();
      await expect(
        memory.configure(adminContext(t.org.id), { retentionDays: 1096 }),
      ).rejects.toThrow();
      await handle.db
        .update(participantMemoryConsents)
        .set({ lastUsedAt: sql`now() - interval '366 days'` })
        .where(eq(participantMemoryConsents.organizationId, t.org.id));
      expect(
        (await memory.view(ctx, identity, t.next.event.slug))?.offer,
      ).toBeNull();
      const cleanup = createParticipantMemoryCleanup(
        handle.db,
        defaultParticipantMemoryRetention,
      );
      expect((await cleanup.cleanupOrganization(t.org.id)).consentsClosed).toBe(
        1,
      );
      expect(await rows(t.org.id)).toEqual({
        profiles: [],
        vehicles: [],
        passengers: [],
        documents: [],
      });
    });
  },
);
