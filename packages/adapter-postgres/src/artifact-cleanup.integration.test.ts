import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDatabase, migrate } from './database-service.js';
import { createArtifactCleanupRepository } from './artifact-cleanup.js';
import { artifactJobs } from './artifact-job-schema.js';
import { workbasketSeed } from './workbasket-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('artifact retention database invariants', () => {
  it('batches own expired jobs, preserves foreign/live jobs, and clears references consistently', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const own = await seed('retention-own');
      const foreign = await seed('retention-foreign');
      const cutoff = new Date();
      const jobs = [];
      for (const [owner, expiresAt] of [
        [own, new Date(cutoff.getTime() - 1)],
        [own, new Date(cutoff.getTime() - 1)],
        [foreign, new Date(cutoff.getTime() - 1)],
        [own, new Date(cutoff.getTime() + 60000)],
      ] as const) {
        const [job] = await db
          .insert(artifactJobs)
          .values({
            organizationId: owner.org.id,
            eventId: owner.event.id,
            kind: 'waiver_pdf',
            idempotencyKey: crypto.randomUUID(),
            status: 'ready',
            expiresAt,
            objectId: crypto.randomUUID(),
            sha256: 'a'.repeat(64),
            contentType: 'application/pdf',
          })
          .returning();
        jobs.push(job!);
      }
      const repo = createArtifactCleanupRepository(db);
      expect(await repo.listExpired(own.ctx, cutoff, 1)).toHaveLength(1);
      expect(await repo.listExpired(own.ctx, cutoff, 100)).toHaveLength(2);
      await repo.clearObject(foreign.ctx, jobs[0]!.id, jobs[0]!.objectId!);
      expect(
        (
          await db
            .select()
            .from(artifactJobs)
            .where(eq(artifactJobs.id, jobs[0]!.id))
        )[0]?.objectId,
      ).toBe(jobs[0]!.objectId);
      await repo.clearObject(own.ctx, jobs[0]!.id, jobs[0]!.objectId!);
      expect(
        (
          await db
            .select()
            .from(artifactJobs)
            .where(eq(artifactJobs.id, jobs[0]!.id))
        )[0],
      ).toMatchObject({ objectId: null, sha256: null, contentType: null });
      expect(await repo.listExpired(own.ctx, cutoff, 100)).toEqual([
        { id: jobs[1]!.id, objectId: jobs[1]!.objectId },
      ]);
      for (const job of jobs.slice(2))
        expect(
          (
            await db
              .select()
              .from(artifactJobs)
              .where(eq(artifactJobs.id, job.id))
          )[0]?.objectId,
        ).toBe(job.objectId);
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});
