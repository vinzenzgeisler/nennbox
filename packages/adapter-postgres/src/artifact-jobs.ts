import { randomUUID } from 'node:crypto';
import { lifecycleActor } from './event-delete.js';
import { eventLifecycleAudit } from './schema/event-lifecycle-audit.js';
import { and, eq, lt, or, sql } from 'drizzle-orm';
import type { ArtifactJobRepository } from '@nennbox/core';
import { artifactJobAudit, artifactJobs } from './artifact-job-schema.js';
import {
  ARTIFACT_EXPIRY_MS,
  enqueueConflict,
  enqueueSuccess,
  toArtifactJob,
} from './artifact-job-mapping.js';
import type { Database } from './database.js';

export function createArtifactJobRepository(
  db: Database,
): ArtifactJobRepository {
  return {
    recordDownload: async (ctx, id) => {
      const [job] = await db
        .select()
        .from(artifactJobs)
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
          ),
        );
      if (!job || job.kind !== 'entries_csv') return;
      if (!ctx.permissions.has('role:admin')) throw new Error('Forbidden');
      await db.insert(eventLifecycleAudit).values({
        organizationId: ctx.organizationId,
        eventId: job.eventId,
        action: 'export_downloaded',
        actor: lifecycleActor(ctx),
        details: { jobId: id },
      });
    },
    enqueue: async (ctx, input) => {
      const result = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(artifactJobs)
          .values({
            organizationId: ctx.organizationId,
            eventId: input.eventId,
            kind: input.kind,
            registrationGroupId: input.registrationGroupId ?? null,
            fields: [...(input.fields ?? [])],
            filters: input.filters ?? {},
            delimiter: input.delimiter ?? ';',
            idempotencyKey: input.idempotencyKey,
          })
          .onConflictDoNothing({
            target: [artifactJobs.organizationId, artifactJobs.idempotencyKey],
          })
          .returning();
        if (inserted) {
          if (input.kind === 'entries_csv')
            await tx.insert(eventLifecycleAudit).values({
              organizationId: ctx.organizationId,
              eventId: input.eventId,
              action: 'export_requested',
              actor: lifecycleActor(ctx),
              details: {
                jobId: inserted.id,
                fields: (input.fields ?? []).join(','),
              },
            });
          await tx.insert(artifactJobAudit).values({
            organizationId: ctx.organizationId,
            eventId: input.eventId,
            artifactJobId: inserted.id,
            actor: ctx.subject
              ? `${ctx.subject.issuer}|${ctx.subject.subject}`
              : 'system',
          });
          const envelope = {
            type: 'artifact.generate',
            schemaVersion: 1,
            organizationId: ctx.organizationId,
            correlationId: input.idempotencyKey,
            payload: { artifactJobId: inserted.id },
          };
          await tx.execute(
            sql`select graphile_worker.add_job('artifact_generate', ${JSON.stringify(envelope)}::json, null, now(), 25, ${`artifact:${inserted.id}`})`,
          );
          return enqueueSuccess(inserted);
        }
        const [existing] = await tx
          .select()
          .from(artifactJobs)
          .where(
            and(
              eq(artifactJobs.organizationId, ctx.organizationId),
              eq(artifactJobs.idempotencyKey, input.idempotencyKey),
            ),
          )
          .limit(1);
        if (
          !existing ||
          existing.eventId !== input.eventId ||
          existing.kind !== input.kind ||
          existing.registrationGroupId !==
            (input.registrationGroupId ?? null) ||
          JSON.stringify(existing.fields) !==
            JSON.stringify([...(input.fields ?? [])]) ||
          JSON.stringify(existing.filters) !==
            JSON.stringify(input.filters ?? {}) ||
          existing.delimiter !== (input.delimiter ?? ';')
        )
          return enqueueConflict();
        return enqueueSuccess(existing);
      });
      if (!result.ok) return result;
      return { ok: true, job: toArtifactJob(result.row) };
    },
    getById: async (ctx, id) => {
      const [row] = await db
        .select()
        .from(artifactJobs)
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
          ),
        )
        .limit(1);
      return row ? toArtifactJob(row) : null;
    },
    listByEvent: async (ctx, eventId, kind, limit) => {
      const rows = await db
        .select()
        .from(artifactJobs)
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.eventId, eventId),
          ),
        )
        .orderBy(sql`${artifactJobs.createdAt} desc`)
        .limit(limit);
      return rows.map(toArtifactJob);
    },
    claim: async (ctx, id) => {
      const claimToken = randomUUID();
      return db.transaction(async (tx) => {
        const objectId = randomUUID();
        const [row] = await tx
          .update(artifactJobs)
          .set({
            objectId,
            status: 'processing',
            attempts: sql`${artifactJobs.attempts} + 1`,
            error: null,
            claimedAt: new Date(),
            claimToken,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(artifactJobs.organizationId, ctx.organizationId),
              eq(artifactJobs.id, id),
              or(
                eq(artifactJobs.status, 'queued'),
                and(
                  eq(artifactJobs.status, 'processing'),
                  lt(artifactJobs.claimedAt, sql`now() - interval '5 minutes'`),
                ),
              ),
            ),
          )
          .returning();
        if (!row) return null;
        // This commits before generation/IO. It survives event/job cascades and
        // covers ambiguous storage failures and worker termination after upload.
        await tx.execute(sql`insert into registration_upload_cleanup (organization_id, object_id)
        values (${ctx.organizationId}, ${objectId}) on conflict do nothing`);
        return { ...toArtifactJob(row), claimToken };
      });
    },
    publishOutput: async (ctx, id, claimToken, upload) => {
      await db.transaction(async (tx) => {
        const [job] = await tx
          .select()
          .from(artifactJobs)
          .where(
            and(
              eq(artifactJobs.organizationId, ctx.organizationId),
              eq(artifactJobs.id, id),
              eq(artifactJobs.status, 'processing'),
              eq(artifactJobs.claimToken, claimToken),
            ),
          )
          .for('update');
        // Erasure or a newer lease won: never write the bytes held in memory.
        if (!job?.objectId) return;
        await tx.execute(sql`select object_id from registration_upload_cleanup
          where organization_id = ${ctx.organizationId} and object_id = ${job.objectId} for update`);
        const ref = await upload(job.objectId);
        if (
          ref.organizationId !== ctx.organizationId ||
          ref.objectId !== job.objectId
        )
          throw new Error('Artifact output reservation mismatch');
        await tx
          .update(artifactJobs)
          .set({
            status: 'ready',
            expiresAt: new Date(Date.now() + ARTIFACT_EXPIRY_MS),
            claimedAt: null,
            claimToken: null,
            sha256: ref.sha256,
            contentType: ref.contentType,
            error: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(artifactJobs.organizationId, ctx.organizationId),
              eq(artifactJobs.id, id),
            ),
          );
        // Keep cleanup intent: claimPending excludes all live artifact references.
        // Once erasure deletes the job the same durable intent becomes eligible.
      });
    },
    release: async (ctx, id, claimToken) => {
      await db
        .update(artifactJobs)
        .set({
          status: 'queued',
          objectId: null,
          claimedAt: null,
          claimToken: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
            eq(artifactJobs.status, 'processing'),
            eq(artifactJobs.claimToken, claimToken),
          ),
        );
    },
    complete: async (ctx, id, claimToken, ref) => {
      if (ref.organizationId !== ctx.organizationId)
        throw new Error('Artifact owner mismatch');
      await db.execute(sql`insert into registration_upload_cleanup (organization_id, object_id)
        values (${ctx.organizationId}, ${ref.objectId}) on conflict do nothing`);
      await db
        .update(artifactJobs)
        .set({
          status: 'ready',
          expiresAt: new Date(Date.now() + ARTIFACT_EXPIRY_MS),
          claimedAt: null,
          claimToken: null,
          objectId: ref.objectId,
          sha256: ref.sha256,
          contentType: ref.contentType,
          error: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
            eq(artifactJobs.status, 'processing'),
            eq(artifactJobs.claimToken, claimToken),
          ),
        );
    },
    fail: async (ctx, id, claimToken, error) => {
      await db
        .update(artifactJobs)
        .set({
          status: 'failed',
          objectId: null,
          claimedAt: null,
          claimToken: null,
          error: error.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
            eq(artifactJobs.status, 'processing'),
            eq(artifactJobs.claimToken, claimToken),
          ),
        );
    },
  };
}
