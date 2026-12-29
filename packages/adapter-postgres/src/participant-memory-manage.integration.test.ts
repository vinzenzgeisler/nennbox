import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { participantMemoryConsentTerms } from '@nennbox/core';
import {
  createDatabase,
  entries,
  entryDocuments,
  events,
  migrate,
  organizations,
  participantMemoryConsents,
  participantMemoryDocuments,
  participantMemoryPassengers,
  participantMemoryProfiles,
  participantMemoryVehicles,
} from './index.js';
import { memoryFixture, publicContext } from './participant-memory-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const version = participantMemoryConsentTerms.version;
const email = 'memory-owner@example.test';
describe.skipIf(!url)(
  'participant memory management: organization, consent and erasure',
  () => {
    let handle: Awaited<ReturnType<typeof createDatabase>>;
    const orgs: string[] = [];
    beforeAll(async () => {
      await migrate(url!);
      handle = await createDatabase(url!);
    }, 60_000);
    afterAll(async () => {
      if (!handle) return;
      try {
        for (const id of orgs) {
          await handle.db.transaction(async (tx) => {
            await tx.execute(
              sql`select set_config('app.event_maintenance','on',true)`,
            );
            await tx
              .update(events)
              .set({ status: 'closed' })
              .where(eq(events.organizationId, id));
          });
          await handle.db.delete(events).where(eq(events.organizationId, id));
          await handle.db.delete(organizations).where(eq(organizations.id, id));
        }
      } finally {
        await handle.pool.end();
      }
    });
    const f = () => memoryFixture(handle.db, orgs);
    it('is off by default; enabling alone grants no consent or stored data', async () => {
      const fx = f();
      const t = await fx.tenant('ManageOff');
      await fx.registration(t, { email });
      const repo = fx.repository();
      const ctx = publicContext(t.org.id);
      expect(
        await repo.manage!(ctx, { organizationId: t.org.id, email }),
      ).toBeNull();
      const s = await fx.enableAndSignIn(t, email);
      expect(await s.memory.manage!(s.ctx, s.identity!)).toMatchObject({
        consent: { granted: false },
        retentionDays: 730,
        vehicles: [],
      });
    });
    it('manages consent and own vehicles even after every event has closed', async () => {
      const fx = f();
      const t = await fx.tenant('ManageClosed');
      await fx.registration(t, { email, make: 'Yamaha' });
      const s = await fx.enableAndSignIn(t, email);
      expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
        true,
      );
      await handle.db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        await tx
          .update(events)
          .set({ status: 'closed' })
          .where(eq(events.organizationId, t.org.id));
      });
      expect(
        await s.memory.view(s.ctx, s.identity!, 'bergpreis-2030'),
      ).toBeNull();
      const view = await s.memory.manage!(s.ctx, s.identity!);
      expect(view).toMatchObject({
        consent: { granted: true },
        vehicles: [{ label: 'Yamaha 911' }],
      });
      expect(Object.keys(view!.vehicles[0]!).sort()).toEqual([
        'description',
        'id',
        'label',
      ]);
      expect(JSON.stringify(view)).not.toMatch(
        /bloodGroup|emergencyContact|passenger|WP0ZZZ/,
      );
    });
    it('separates the same email across two organizations and rejects crossed consent/erase contexts', async () => {
      const fx = f();
      const a = await fx.tenant('ManageA');
      const b = await fx.tenant('ManageB');
      await fx.registration(a, { email, make: 'Alfa' });
      await fx.registration(b, { email, make: 'BMW' });
      const sa = await fx.enableAndSignIn(a, email);
      const sb = await fx.enableAndSignIn(b, email);
      for (const s of [sa, sb])
        expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
          true,
        );
      expect(await sa.memory.manage!(sa.ctx, sb.identity!)).toBeNull();
      expect(await sa.memory.grantConsent(sa.ctx, sb.identity!, version)).toBe(
        false,
      );
      await sa.memory.revokeConsent(sa.ctx, sb.identity!);
      expect(
        (await sb.memory.manage!(sb.ctx, sb.identity!))!.consent.granted,
      ).toBe(true);
      expect(
        (await sa.memory.manage!(sa.ctx, sa.identity!))!.vehicles[0]!.label,
      ).toBe('Alfa 911');
      expect(
        (await sb.memory.manage!(sb.ctx, sb.identity!))!.vehicles[0]!.label,
      ).toBe('BMW 911');
    });
    it('does not disclose stored vehicles when an address becomes shared', async () => {
      const fx = f();
      const t = await fx.tenant('ManageShared');
      await fx.registration(t, { email, firstName: 'First' });
      const s = await fx.enableAndSignIn(t, email);
      expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
        true,
      );
      await fx.registration(t, { email, firstName: 'Second' });
      const shared = await s.memory.manage!(s.ctx, s.identity!);
      expect(shared).toMatchObject({
        consent: { granted: false, grantedAt: null },
        vehicles: [],
      });
      expect(Object.keys(shared!).sort()).toEqual([
        'consent',
        'retentionDays',
        'vehicles',
      ]);
    });
    it('rolls back earlier document adoptions if a later selection is unavailable', async () => {
      const fx = f();
      const t = await fx.tenant('AtomicTake');
      const source = await fx.registration(t, { email });
      await fx.document(t, source.entry.id, '2030-12-31');
      const s = await fx.enableAndSignIn(t, email);
      expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
        true,
      );
      const target = await fx.registration(t, { email, event: 'next' });
      const offer = (await s.memory.view(s.ctx, s.identity!, 'bergpreis-2030'))!
        .offer!;
      expect(offer.documents).toHaveLength(1);
      expect(
        await s.memory.take(s.ctx, s.identity!, {
          eventSlug: 'bergpreis-2030',
          documents: [
            { id: offer.documents[0]!.id, entryId: target.entry.id },
            { id: crypto.randomUUID(), entryId: target.entry.id },
          ],
        }),
      ).toBeNull();
      expect(
        await handle.db
          .select()
          .from(entryDocuments)
          .where(
            and(
              eq(entryDocuments.organizationId, t.org.id),
              eq(entryDocuments.entryId, target.entry.id),
            ),
          ),
      ).toEqual([]);
    });
    it('revocation removes every derived table, keeps only a non-cleartext consent audit and leaves entries and the other club unchanged', async () => {
      const fx = f();
      const a = await fx.tenant('EraseA');
      const b = await fx.tenant('EraseB');
      const reg = await fx.registration(a, { email });
      await fx.document(a, reg.entry.id, '2030-12-31');
      await fx.registration(b, { email });
      const sa = await fx.enableAndSignIn(a, email);
      const sb = await fx.enableAndSignIn(b, email);
      for (const s of [sa, sb])
        expect(await s.memory.grantConsent(s.ctx, s.identity!, version)).toBe(
          true,
        );
      expect(
        await handle.db
          .select()
          .from(participantMemoryDocuments)
          .where(eq(participantMemoryDocuments.organizationId, a.org.id)),
      ).toHaveLength(1);
      await sa.memory.revokeConsent(sa.ctx, sa.identity!);
      for (const table of [
        participantMemoryProfiles,
        participantMemoryVehicles,
        participantMemoryPassengers,
        participantMemoryDocuments,
      ]) {
        expect(
          await handle.db
            .select()
            .from(table)
            .where(eq(table.organizationId, a.org.id)),
        ).toEqual([]);
      }
      const [audit] = await handle.db
        .select()
        .from(participantMemoryConsents)
        .where(eq(participantMemoryConsents.organizationId, a.org.id));
      expect(audit).toMatchObject({
        email: null,
        ownerPersonId: null,
        revokedReason: 'withdrawn',
        wordingVersion: version,
      });
      expect(audit!.revokedAt).not.toBeNull();
      expect(audit!.emailHash).toMatch(/^[a-f0-9]{64}$/);
      expect(await sa.memory.manage!(sa.ctx, sa.identity!)).toMatchObject({
        consent: { granted: false },
        vehicles: [],
      });
      expect(
        (await sb.memory.manage!(sb.ctx, sb.identity!))!.consent.granted,
      ).toBe(true);
      const [entry] = await handle.db
        .select()
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, a.org.id),
            eq(entries.id, reg.entry.id),
          ),
        );
      expect(entry!.verificationStatus).toBe('verified');
      expect(entry!.deletedAt).toBeNull();
    });
  },
);
