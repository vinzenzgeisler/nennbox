import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { runMigrations } from 'graphile-worker';
import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  organizationId,
  uploadEntryDocument,
} from '@nennbox/core';
import { createLocalObjectStorage } from '@nennbox/adapter-local-storage';
import {
  createDatabase,
  createEntryDocumentsRepository,
  migrate,
  entryDocuments,
  entries,
  people,
  events,
  organizations,
  messageCampaigns,
  emailOutbox,
} from '@nennbox/adapter-postgres';
import { seedCommunityDemo } from './community-demo-seed.js';
import {
  createDemoDocument,
  legacyDemoDocumentHash,
} from './community-demo-pdf.js';
import { demoEmail } from './community-demo-profiles.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('seeded demo PDF storage and upgrades', () => {
  it('downloads readable documents, repairs only seed placeholders and preserves organizer uploads', async () => {
    const root = await mkdtemp(join(tmpdir(), 'nennbox-demo-documents-'));
    vi.stubEnv('STORAGE_LOCAL_ROOT', root);
    await runMigrations({ connectionString: url! });
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const slug = `demo-pdf-${crypto.randomUUID()}`;
    const [org] = await db
      .insert(organizations)
      .values({
        slug,
        name: 'PDF seed test',
        timezone: 'Europe/Berlin',
        locale: 'de',
      })
      .returning();
    try {
      const options = {
        organizationSlug: slug,
        deploymentMode: 'cloud' as const,
        eventName: 'Demo-Bergpreis 2028',
      };
      await seedCommunityDemo(db, options);
      const ctx = createRequestContext({
        deploymentMode: 'cloud',
        organizationId: organizationId(org!.id),
        permissions: new Set(['entry:read', 'entry:write']),
        capabilities: new Set(),
        correlationId: slug,
      });
      const repo = createEntryDocumentsRepository(db);
      const storage = createLocalObjectStorage(root);
      const read = () =>
        db
          .select()
          .from(entryDocuments)
          .where(eq(entryDocuments.organizationId, org!.id))
          .orderBy(entryDocuments.id);
      const initial = await read();
      expect(initial).toHaveLength(3);
      expect(initial.filter((doc) => doc.status === 'reviewed')).toHaveLength(
        1,
      );
      expect(initial.filter((doc) => doc.status === 'uploaded')).toHaveLength(
        2,
      );
      for (const doc of initial) {
        const stored = await storage.get(ctx.organizationId, doc.objectId);
        expect(stored?.ref.sha256).toBe(doc.sha256);
        const path = join(root, `${doc.id}.pdf`);
        await writeFile(path, stored!.body);
        const text = execFileSync('pdftotext', ['-layout', path, '-'], {
          encoding: 'utf8',
        });
        expect(text).toContain('Demo-Bergpreis 2028');
        expect(text).toContain(
          doc.status === 'reviewed' ? 'Thomas Berger' : 'Anja Richter',
        );
        expect(text).toContain(
          doc.typeKey === 'fahrerlizenz' ? 'Fahrerlizenz' : 'Fahrzeugschein',
        );
        expect(text).toContain('Kein gültiger Nachweis.');
      }
      await seedCommunityDemo(db, options);
      expect(await read()).toEqual(initial);

      const [anja] = await db
        .select({ id: entries.id })
        .from(entries)
        .innerJoin(people, eq(people.id, entries.driverPersonId))
        .where(
          and(
            eq(entries.organizationId, org!.id),
            eq(people.emailNormalized, demoEmail(3)),
          ),
        );
      const seedLegacy = async (
        entryId: string,
        typeKey: string,
        actor: string,
      ) => {
        const result = await uploadEntryDocument(
          ctx,
          {
            entryId,
            typeKey,
            fileName: 'old.pdf',
            contentType: 'application/pdf',
            body: new TextEncoder().encode(
              '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF',
            ),
            actor,
          },
          { documents: repo, storage },
        );
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error(result.reason);
        expect(result.value.sha256).toBe(legacyDemoDocumentHash);
        return result.value;
      };
      const repair = await seedLegacy(anja!.id, 'fahrerlizenz', 'demo-seed');
      // Identical bytes from an organizer must not be interpreted as seed-owned.
      const untouched = await seedLegacy(
        anja!.id,
        'fahrzeugschein',
        'organizer',
      );
      const thomas = initial.find((doc) => doc.status === 'reviewed')!;
      const real = await uploadEntryDocument(
        ctx,
        {
          entryId: thomas.entryId,
          typeKey: 'fahrerlizenz',
          fileName: 'organizer.pdf',
          contentType: 'application/pdf',
          body: await createDemoDocument(
            'Eigener Nachweis',
            'fahrerlizenz',
            options.eventName,
          ),
          actor: 'organizer',
        },
        { documents: repo, storage },
      );
      expect(real.ok).toBe(true);
      await seedCommunityDemo(db, options);
      const upgraded = await read();
      expect(upgraded).toHaveLength(7);
      const latest = await repo.listByEntry(ctx, anja!.id);
      expect(latest.ok).toBe(true);
      if (!latest.ok) throw new Error(latest.reason);
      const repaired = latest.value.find(
        (doc) => doc.typeKey === 'fahrerlizenz',
      )!;
      expect(repaired.id).not.toBe(repair.id);
      expect(repaired.sha256).not.toBe(legacyDemoDocumentHash);
      const repairedObject = await storage.get(
        ctx.organizationId,
        repaired.objectId,
      );
      const repairedPath = join(root, 'repaired.pdf');
      await writeFile(repairedPath, repairedObject!.body);
      expect(
        execFileSync('pdftotext', [repairedPath, '-'], { encoding: 'utf8' }),
      ).toContain('Anja Richter');
      expect(
        latest.value.find((doc) => doc.typeKey === 'fahrzeugschein')?.id,
      ).toBe(untouched.id);
      // Historical versions remain intact; future seeds add no more versions.
      expect(upgraded.find((doc) => doc.id === repair.id)?.sha256).toBe(
        legacyDemoDocumentHash,
      );
      await seedCommunityDemo(db, options);
      expect(await read()).toEqual(upgraded);
    } finally {
      try {
        await db
          .delete(messageCampaigns)
          .where(eq(messageCampaigns.organizationId, org!.id));
        await db
          .delete(emailOutbox)
          .where(eq(emailOutbox.organizationId, org!.id));
        await db.delete(events).where(eq(events.organizationId, org!.id));
        await db.delete(organizations).where(eq(organizations.id, org!.id));
      } finally {
        await pool.end();
        vi.unstubAllEnvs();
        await rm(root, { recursive: true, force: true });
      }
    }
  }, 60_000);
});
