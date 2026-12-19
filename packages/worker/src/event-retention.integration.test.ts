import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createDatabase,
  createEventRetentionRepository,
  migrate,
  organizations,
  events,
  eventRetentionObjects,
  eventRetentionCorrespondence,
  entryDocuments,
} from '@nennbox/adapter-postgres';
import { organizationId, type ObjectStorageProvider } from '@nennbox/core';
import {
  memoryFixture,
  adminContext,
} from '../../adapter-postgres/src/participants/memory/participant-memory-fixture.js';
import { createEventRetentionTask } from './event-retention.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('event retention worker storage recovery', () => {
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
        await handle.db
          .delete(eventRetentionObjects)
          .where(eq(eventRetentionObjects.organizationId, id));
        await handle.db
          .delete(eventRetentionCorrespondence)
          .where(eq(eventRetentionCorrespondence.organizationId, id));
        await handle.db.delete(events).where(eq(events.organizationId, id));
        await handle.db.delete(organizations).where(eq(organizations.id, id));
      }
    } finally {
      await handle.pool.end();
    }
  });
  it('resumes failed object deletion without restoring PII, and never handles another tenant', async () => {
    const f = memoryFixture(handle.db, orgs);
    const a = await f.tenant('worker-retention-a');
    const b = await f.tenant('worker-retention-b');
    const r = await f.registration(a, { email: 'erase@example.test' });
    const foreign = await f.registration(b, { email: 'keep@example.test' });
    const document = await f.document(a, r.entry.id, null);
    await f.document(b, foreign.entry.id, null);
    await handle.db
      .update(events)
      .set({ startsOn: '2020-06-01', endsOn: '2020-06-02' })
      .where(eq(events.id, a.past.event.id));
    const remove = vi
      .fn()
      .mockRejectedValueOnce(new Error('storage offline'))
      .mockResolvedValue(undefined);
    const storage = { delete: remove } as unknown as ObjectStorageProvider;
    const task = createEventRetentionTask({
      db: handle.db,
      storage,
      communityOrganizationId: a.org.id,
    });
    await expect(task()).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: 'storage offline' })],
    });
    const repo = createEventRetentionRepository(handle.db);
    expect(
      (await repo.preview(adminContext(a.org.id), a.past.event.id))?.erasedAt,
    ).not.toBeNull();
    expect(
      await handle.db
        .select()
        .from(eventRetentionObjects)
        .where(eq(eventRetentionObjects.organizationId, a.org.id)),
    ).toHaveLength(1);
    await task();
    await task();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenLastCalledWith(
      organizationId(a.org.id),
      document!.objectId,
    );
    expect(
      await handle.db
        .select()
        .from(eventRetentionObjects)
        .where(eq(eventRetentionObjects.organizationId, a.org.id)),
    ).toHaveLength(0);
    expect(
      await handle.db
        .select()
        .from(entryDocuments)
        .where(eq(entryDocuments.entryId, foreign.entry.id)),
    ).toHaveLength(1);
  });
});
