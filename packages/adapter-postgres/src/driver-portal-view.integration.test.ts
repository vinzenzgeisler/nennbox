import { randomUUID } from 'node:crypto';
import { eventEntryDocumentTypes, entryDocuments } from './schema/documents.js';
import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { driverPortalSessions } from './schema/driver-portal.js';
import { entryNotes } from './schema/entry-admin.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('driver portal participant information', () => {
  it('projects only owned driver notes and pinned workflow labels/categories with waitlist class/position', async () => {
    const { db, pool } = await createDatabase(url!);
    const foreignSeed = workbasketSeed(db);
    const a = await seedPaths(db, pool, 'portal-info');
    try {
      const b = await foreignSeed('portal-foreign');
      const waiter = await a.addEntry('wait-1', { waitlistPosition: 3 });
      const accepted = await a.addEntry('withdrawn');
      // Deliberately make the current workflow differ from the entries' pin.
      const pinned = (
        await pool.query(
          'SELECT workflow FROM entry_workflow_revision WHERE id=$1',
          [a.revision],
        )
      ).rows[0].workflow;
      pinned.statuses.find((s: { id: string }) => s.id === 'wait-1').labels.de =
        'Warten auf Startplatz';
      const pinnedId = (
        await pool.query(
          "INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason) VALUES($1,$2,3,$3,'test','pin') RETURNING id",
          [a.org.id, a.event.id, JSON.stringify(pinned)],
        )
      ).rows[0].id;
      await pool.query(
        'UPDATE entry SET workflow_revision_id=$1 WHERE organization_id=$2',
        [pinnedId, a.org.id],
      );
      const current = (
        await pool.query(
          "INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason) VALUES($1,$2,4,$3,'test','current') RETURNING id",
          [
            a.org.id,
            a.event.id,
            JSON.stringify({
              ...pinned,
              statuses: pinned.statuses.map((s: object) => ({
                ...s,
                labels: { de: 'Falsche aktuelle Bezeichnung', en: 'Wrong' },
              })),
            }),
          ],
        )
      ).rows[0].id;
      await pool.query(
        'UPDATE entry_workflow_current SET workflow_revision_id=$1 WHERE organization_id=$2 AND event_id=$3',
        [current, a.org.id, a.event.id],
      );
      const otherGroup = (
        await pool.query(
          'INSERT INTO registration_group(organization_id,event_id,person_id) VALUES($1,$2,$3) RETURNING id',
          [a.org.id, a.event.id, a.person.id],
        )
      ).rows[0].id;
      const otherEntry = await a.addEntry('pending');
      await pool.query(
        'UPDATE entry SET registration_group_id=$1 WHERE id=$2',
        [otherGroup, otherEntry],
      );
      const deleted = await a.addEntry('pending');
      await pool.query(
        "UPDATE entry SET deleted_at=now(),deletion_reason='test' WHERE id=$1",
        [deleted],
      );
      await db.insert(entryNotes).values([
        {
          organizationId: a.org.id,
          entryId: waiter,
          visibility: 'driver',
          body: 'Bitte Lizenz mitbringen',
          actor: 'office-private-actor',
        },
        {
          organizationId: a.org.id,
          entryId: waiter,
          visibility: 'internal',
          body: 'Internal secret',
          actor: 'office',
        },
        {
          organizationId: a.org.id,
          entryId: otherEntry,
          visibility: 'driver',
          body: 'Other group secret',
          actor: 'office',
        },
        {
          organizationId: a.org.id,
          entryId: deleted,
          visibility: 'driver',
          body: 'Deleted secret',
          actor: 'office',
        },
        {
          organizationId: b.org.id,
          entryId: b.entry.id,
          visibility: 'driver',
          body: 'Other tenant secret',
          actor: 'office',
        },
      ]);
      await db.insert(eventEntryDocumentTypes).values({
        organizationId: a.org.id,
        eventId: a.event.id,
        key: 'license',
        name: 'License',
        required: true,
        hint: 'Show both sides',
      });
      await db.insert(entryDocuments).values({
        organizationId: a.org.id,
        eventId: a.event.id,
        entryId: waiter,
        typeKey: 'license',
        objectId: randomUUID(),
        fileName: 'lic\u202Eense\u0007\n.pdf',
        contentType: 'application/pdf',
        size: 20,
        sha256: 'a'.repeat(64),
        uploadedBy: 'driver',
        validUntil: '2031-01-01',
      });
      await pool.query(
        'UPDATE vehicle SET image_url=$1 WHERE id=(SELECT vehicle_id FROM entry WHERE id=$2)',
        ['https://example.test/own-photo.jpg', waiter],
      );
      await pool.query(
        'UPDATE vehicle SET image_url=$1 WHERE id=(SELECT vehicle_id FROM entry WHERE id=$2)',
        ['https://example.test/foreign-photo.jpg', b.entry.id],
      );
      const token = 'a'.repeat(43);
      await db.insert(driverPortalSessions).values({
        organizationId: a.org.id,
        eventId: a.event.id,
        registrationGroupId: a.group.id,
        tokenHash: hashPersonalLinkToken(token),
        expiresAt: new Date(Date.now() + 60_000),
      });
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      const view = await portal.view(a.ctx, token);
      // seedPaths opens the persisted event after creating its draft fixture.
      expect(view?.eventStatus).toBe('open');
      expect(view?.entries).toHaveLength(2);
      expect(view?.entries.find((e) => e.id === waiter)?.documents).toEqual([
        expect.objectContaining({
          key: 'license',
          hint: 'Show both sides',
          fileName: 'license.pdf',
          validUntil: '2031-01-01',
          uploadedAt: expect.any(String),
          status: 'uploaded',
        }),
      ]);
      expect(view?.entries.find((e) => e.id === accepted)?.documents).toEqual([
        expect.objectContaining({
          key: 'license',
          hint: 'Show both sides',
          fileName: null,
          validUntil: null,
          uploadedAt: null,
          status: 'missing',
        }),
      ]);

      expect(view?.entries.find((e) => e.id === waiter)).toMatchObject({
        vehicleImageUrl: 'https://example.test/own-photo.jpg',
        className: 'Open',
        status: 'wait-1',
        statusCategory: 'waitlisted',
        statusLabelDe: 'Warten auf Startplatz',
        waitlistPosition: 3,
        notes: [
          expect.objectContaining({
            body: 'Bitte Lizenz mitbringen',
            createdAt: expect.any(String),
          }),
        ],
      });
      expect(view?.entries.find((e) => e.id === accepted)).toMatchObject({
        status: 'withdrawn',
        statusCategory: 'accepted',
        waitlistPosition: null,
        notes: [],
      });
      const serialized = JSON.stringify(view);
      for (const secret of [
        'foreign-photo.jpg',
        'Internal secret',
        'Other group secret',
        'Deleted secret',
        'Other tenant secret',
        'office-private-actor',
        'Falsche aktuelle Bezeichnung',
      ]) {
        expect(serialized).not.toContain(secret);
      }
      expect(await portal.view(b.ctx, token)).toBeNull();
      expect(await portal.view(a.ctx, 'invalid')).toBeNull();
    } finally {
      await a.cleanup();
      await foreignSeed.cleanup();
      await pool.end();
    }
  });
});
