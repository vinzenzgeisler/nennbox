import { enableArchiveSystemOp } from './guards/archive-system-op.js';
import { prepareEventMemoryErasure } from './participants/memory/participant-memory-event-erasure.js';
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { events } from './schema/organization.js';
import { eventLifecycleAudit } from './schema/event-lifecycle-audit.js';

export function lifecycleActor(ctx: RequestContext): string {
  return createHash('sha256')
    .update(
      ctx.organizationId +
        ':' +
        (ctx.subject
          ? ctx.subject.issuer + ':' + ctx.subject.subject
          : 'system'),
    )
    .digest('hex');
}

export async function deletePersistedEvent(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  confirmation: string,
): Promise<boolean> {
  if (!ctx.permissions.has('role:admin')) throw new Error('Forbidden');
  return db.transaction(async (tx) => {
    // Serialize tenant-wide detach/orphan checks with erasure of other events.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${ctx.organizationId}::text || ':retention', 0))`,
    );
    const scope = and(
      eq(events.organizationId, ctx.organizationId),
      eq(events.id, eventId),
    );
    const [event] = await tx.select().from(events).where(scope).for('update');
    if (!event) return false;
    if (event.name !== confirmation) throw new Error('Invalid confirmation');
    // Invoice inserts reference groups, so lock them before checking accounting.
    await tx.execute(
      sql`select id from registration_group where organization_id = ${ctx.organizationId} and event_id = ${eventId} for update`,
    );
    const accounting = await tx.execute(
      sql`select id from invoice where organization_id = ${ctx.organizationId} and event_id = ${eventId} limit 1`,
    );
    if (accounting.rows.length)
      throw new Error('Accounting records prevent event deletion');
    await enableArchiveSystemOp(tx);
    const reconcileMemory = await prepareEventMemoryErasure(
      tx,
      ctx.organizationId,
      eventId,
    );
    // Durable object tombstones survive event cascades and retry storage failures.
    await tx.execute(sql`
      insert into registration_upload_cleanup (organization_id, object_id)
      select organization_id, object_id from entry_document where organization_id = ${ctx.organizationId} and event_id = ${eventId}
      union select organization_id, object_id from artifact_job where organization_id = ${ctx.organizationId} and event_id = ${eventId} and object_id is not null
      union select organization_id, object_id from registration_form_upload where organization_id = ${ctx.organizationId} and event_id = ${eventId}
      on conflict (organization_id, object_id) do nothing
    `);
    await tx.execute(sql`insert into registration_upload_cleanup(organization_id,object_id)
      select organization_id,(ref->>'objectId')::uuid from email_outbox,jsonb_array_elements(attachment_refs) ref
      where organization_id = ${ctx.organizationId} and event_id = ${eventId} on conflict do nothing`);
    await tx.execute(
      sql`delete from message_campaign where organization_id = ${ctx.organizationId} and event_id = ${eventId}`,
    );
    await tx.execute(
      sql`delete from email_outbox where organization_id = ${ctx.organizationId} and event_id = ${eventId}`,
    );
    await tx.insert(eventLifecycleAudit).values({
      organizationId: ctx.organizationId,
      eventId,
      action: 'deleted',
      actor: lifecycleActor(ctx),
    });
    const persons = await tx.execute<{ id: string }>(
      sql`select distinct person_id as id from registration_group where organization_id = ${ctx.organizationId} and event_id = ${eventId}`,
    );
    const vehicles = await tx.execute<{ id: string }>(
      sql`select vehicle_id as id from entry where organization_id = ${ctx.organizationId} and event_id = ${eventId} union select spare_vehicle_id from entry where organization_id = ${ctx.organizationId} and event_id = ${eventId} and spare_vehicle_id is not null`,
    );
    await tx.execute(sql`insert into registration_upload_cleanup(organization_id,object_id)
      select organization_id,object_id from event_retention_object where organization_id = ${ctx.organizationId} and event_id = ${eventId} on conflict do nothing`);
    await tx.execute(
      sql`delete from event_retention_object where organization_id = ${ctx.organizationId} and event_id = ${eventId}`,
    );
    await tx.delete(events).where(scope);
    for (const person of persons.rows)
      await tx.execute(sql`update person p set first_name = '[erased]', last_name = '[erased]', email = null, email_normalized = null, date_of_birth = null, country = null, deleted_at = now(), deletion_reason = 'event-deleted'
      where organization_id = ${ctx.organizationId} and id = ${person.id}
      and not exists(select 1 from registration_group g where g.organization_id = p.organization_id and g.person_id = p.id)
      and not exists(select 1 from entry e where e.organization_id = p.organization_id and e.driver_person_id = p.id)`);
    for (const vehicle of vehicles.rows)
      await tx.execute(sql`update vehicle v set make = '[erased]',model = '[erased]',year = null,registration = null,vin = null,image_url = null,vehicle_type = null,displacement_cc = null,cylinders = null,transponder_number = null,vehicle_pass_number = null,owner_name = null,history = null,deleted_at = now(),deletion_reason = 'event-deleted'
      where organization_id = ${ctx.organizationId} and id = ${vehicle.id}
      and not exists(select 1 from entry e where e.organization_id = v.organization_id and (e.vehicle_id = v.id or e.spare_vehicle_id = v.id))`);
    await reconcileMemory();
    return true;
  });
}
