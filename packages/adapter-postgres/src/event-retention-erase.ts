import { sql } from 'drizzle-orm';
import { retainAccountingIdentity } from './retention-accounting.js';
import type { TransactionDatabase } from './database.js';

/** Keeps the ledger/FKs, but severs identifying links from expired event entries. */
export async function eraseEventParticipants(
  tx: TransactionDatabase,
  org: string,
  event: string,
) {
  const scope = sql`organization_id = ${org} and event_id = ${event}`;
  await retainAccountingIdentity(tx, org, event);
  // Capture storage references BEFORE deleting rows. Replays deduplicate by tenant/object.
  await tx.execute(sql`
    insert into event_retention_object (organization_id,event_id,object_id)
    select ${org}, ${event}, object_id from (
      select object_id from entry_document where ${scope}
      union select object_id from registration_form_upload where ${scope}
      union select object_id from artifact_job where ${scope} and object_id is not null
      union select (ref->>'objectId')::uuid from email_outbox, jsonb_array_elements(attachment_refs) ref
        where ${scope}
    ) objects on conflict do nothing
  `);
  // Preserve only sent financial correspondence under its separate six-year legal hold.
  await tx.execute(sql`
    insert into event_retention_correspondence
      (organization_id,event_id,source_id,recipient,template_key,variables,sent_at,retain_until)
    select organization_id,event_id,id,recipient,template_key,
      jsonb_strip_nulls(jsonb_build_object(
        'amount', case when jsonb_typeof(variables->'amount') = 'string' then variables->'amount' end,
        'paymentReference', case when jsonb_typeof(variables->'paymentReference') = 'string' then variables->'paymentReference' end,
        'recipientName', case when jsonb_typeof(variables->'recipientName') = 'string' then variables->'recipientName' end,
        'eventName', case when jsonb_typeof(variables->'eventName') = 'string' then variables->'eventName' end
      )),sent_at,
      (date_trunc('year',sent_at at time zone 'UTC') + interval '7 years') at time zone 'UTC'
    from email_outbox where ${scope} and sent_at is not null
      and template_key in ('payment-received','refund')
      and (date_trunc('year',sent_at at time zone 'UTC') + interval '7 years') at time zone 'UTC' > now()
    on conflict do nothing
  `);
  // Campaign references must disappear before their outbox FK target.
  await tx.execute(sql`delete from message_campaign where ${scope}`);
  await tx.execute(sql`delete from email_outbox where ${scope}`);
  for (const table of [
    'ticket',
    'entry_document',
    'registration_form_upload',
    'registration_form_draft',
    'artifact_job',
    'participant_email_change',
    'participant_mail_token',
    'driver_portal_link',
    'driver_portal_session',
    'registration_group_email_verification',
    'public_entry_submission',
    'entry_passenger',
    'consent_evidence',
    'entry_change_request',
  ]) {
    await tx.execute(sql`delete from ${sql.identifier(table)} where ${scope}`);
  }
  await tx.execute(sql`update driver_portal_audit_event set actor = 'retention'
    where ${scope} and actor is not null`);
  const entryScope = sql`organization_id = ${org} and entry_id in
    (select id from entry where ${scope})`;
  await tx.execute(sql`delete from entry_note where ${entryScope}`);
  // Audit identities are pseudonymous row UUIDs; never keep field values or free text.
  await tx.execute(
    sql`update entry_data_audit_event set changes = '{}', actor = 'retention', copied_from_id = null where ${entryScope}`,
  );
  await tx.execute(
    sql`update entry_audit_event set actor = 'retention', reason = '[erased]' where ${entryScope}`,
  );
  await tx.execute(
    sql`update entry_admin_action_audit_event set actor = 'retention', reason = '[erased]', before_value = null, after_value = null where ${entryScope}`,
  );
  await tx.execute(
    sql`update entry_amount_adjustment set actor = 'retention', reason = '[erased]' where ${entryScope}`,
  );

  await tx.execute(
    sql`update entry_status_dimension_audit set actor = 'retention', reason = '[erased]' where ${entryScope}`,
  );
  await tx.execute(
    sql`update entry_status_hints_audit set actor = 'retention', reason = '[erased]' where ${entryScope}`,
  );
  await tx.execute(sql`set constraints entry_org_group_fk deferred`);
  const groups = await tx.execute<{ id: string; person_id: string }>(
    sql`select id,person_id from registration_group where ${scope} order by id for update`,
  );
  for (const group of groups.rows) {
    // Always detach. A reused person remains untouched in other events.
    const anon = await tx.execute<{ id: string }>(sql`insert into person
      (organization_id,first_name,last_name,deleted_at,deletion_reason)
      values (${org},'[erased]','[erased]',now(),'event-retention') returning id`);
    const id = anon.rows[0]!.id;
    await tx.execute(sql`update registration_group set person_id = ${id},
      contact_email = null,language = null,guardian_name = null,guardian_email = null,
      phone = null,blood_group = null,license_number = null,license_valid_until = null,
      street = null,postal_code = null,city = null,emergency_contact_name = null,
      emergency_contact_phone = null,publication_preference = null,custom_answers = '{}'
      where organization_id = ${org} and id = ${group.id}`);
    await tx.execute(sql`update entry set driver_person_id = ${id}
      where organization_id = ${org} and registration_group_id = ${group.id}`);
    await tx.execute(sql`update person p set first_name = '[erased]',last_name = '[erased]',
      email = null,email_normalized = null,date_of_birth = null,country = null,
      deleted_at = now(),deletion_reason = 'event-retention'
      where p.organization_id = ${org} and p.id = ${group.person_id}
      and not exists (select 1 from registration_group g where g.organization_id = ${org} and g.person_id = p.id)
      and not exists (select 1 from entry e where e.organization_id = ${org} and e.driver_person_id = p.id)`);
  }
  const vehicleRows = await tx.execute<{ id: string }>(sql`
    select vehicle_id as id from entry where ${scope}
    union select spare_vehicle_id from entry where ${scope} and spare_vehicle_id is not null
  `);
  for (const vehicle of vehicleRows.rows) {
    const anon = await tx.execute<{ id: string }>(sql`insert into vehicle
      (organization_id,make,model,deleted_at,deletion_reason)
      values (${org},'[erased]','[erased]',now(),'event-retention') returning id`);
    await tx.execute(sql`update entry set
      vehicle_id = case when vehicle_id = ${vehicle.id} then ${anon.rows[0]!.id}::uuid else vehicle_id end,
      spare_vehicle_id = case when spare_vehicle_id = ${vehicle.id} then ${anon.rows[0]!.id}::uuid else spare_vehicle_id end
      where ${scope}`);
    await tx.execute(sql`update vehicle v set make = '[erased]',model = '[erased]',year = null,
      registration = null,vin = null,image_url = null,vehicle_type = null,
      displacement_cc = null,cylinders = null,transponder_number = null,vehicle_pass_number = null,
      owner_name = null,history = null,deleted_at = now(),deletion_reason = 'event-retention'
      where v.organization_id = ${org} and v.id = ${vehicle.id}
      and not exists (select 1 from entry e where e.organization_id = ${org}
        and (e.vehicle_id = v.id or e.spare_vehicle_id = v.id))`);
  }
  await tx.execute(sql`update entry set deleted_at = coalesce(deleted_at,now()),
    deletion_reason = 'event-retention',status_hints = '{}'
    where ${scope}`);
  // Invalidations only signal future readers; remove the identifying projection now.
  // Hold the cache row lock until commit so concurrent readers cannot republish old data.
  await tx.execute(sql`delete from workbasket_cache where ${scope}`);
  await tx.execute(sql`delete from workbasket_invalidation where ${scope}`);
  // No invoice/payment/provider rows are deleted: statutory accounting minimum is ten years.
}
