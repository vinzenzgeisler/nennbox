-- Complete the operational mutation inventory. Delivery queues, artifact generation,
-- derived workbasket caches/invalidation logs and retention bookkeeping deliberately
-- remain writable: these implement reads, delivery or privileged maintenance.
CREATE OR REPLACE FUNCTION guard_archived_event_data() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE data jsonb; org uuid; eid uuid; state text;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME = 'event' THEN
    IF TG_OP <> 'INSERT' AND OLD.status = 'archived' THEN
      RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000';
    END IF;
  ELSE
    FOREACH data IN ARRAY ARRAY[to_jsonb(OLD),to_jsonb(NEW)] LOOP
      IF data IS NULL THEN CONTINUE; END IF;
      org := (data->>'organization_id')::uuid;
      -- Check every reference independently (not just the first non-null one).
      -- In particular, reparenting cannot hide the archived OLD owner, nor can
      -- a mismatched direct event_id hide an archived payment/campaign owner.
      FOR eid IN
        SELECT (data->>'event_id')::uuid
        UNION SELECT event_id FROM entry
          WHERE organization_id=org AND id=(data->>'entry_id')::uuid
        UNION SELECT event_id FROM registration_group
          WHERE organization_id=org AND id=(data->>'registration_group_id')::uuid
        UNION SELECT event_id FROM invoice
          WHERE organization_id=org AND id=(data->>'invoice_id')::uuid
        UNION SELECT i.event_id FROM invoice_payment p JOIN invoice i
          ON i.organization_id=p.organization_id AND i.id=p.invoice_id
          WHERE p.organization_id=org AND p.id IN
            ((data->>'payment_id')::uuid,(data->>'reverses_payment_id')::uuid)
        UNION SELECT event_id FROM message_campaign
          WHERE organization_id=org AND id=(data->>'campaign_id')::uuid
        UNION SELECT event_id FROM entry_passenger
          WHERE organization_id=org AND id=(data->>'passenger_id')::uuid
      LOOP
        SELECT status INTO state FROM event WHERE organization_id=org AND id=eid FOR SHARE;
        IF state = 'archived' THEN
          RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000';
        END IF;
      END LOOP;
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'entry_workflow_revision','entry_workflow_current','entry_workflow_audit',
    'entry_audit_event','entry_data_audit_event','entry_admin_action_audit_event',
    'entry_document_audit','invoice_payment_audit_event','timing_audit',
    'entry_passenger_link','entry_passenger_consent_evidence',
    'public_entry_submission','registration_group_email_verification','consent_evidence',
    'registration_form_config_audit','registration_form_draft','registration_form_upload',
    'event_public_registration_rate_limit_override','public_registration_rate_limit_override_audit',
    'driver_portal_link','driver_portal_session','driver_portal_audit_event',
    'event_waitlist_settings','start_number_range','entry_start_number_claim',
    'message_template','message_campaign','message_campaign_recipient','message_campaign_audit',
    'payment_checkout_session','payment_provider_event','payment_refund_intent','payment_refund_reservation',
    'module_activation_audit'
  ] LOOP
    EXECUTE format('CREATE TRIGGER archive_read_only BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION guard_archived_event_data()', tab);
  END LOOP;
END $$;
--> statement-breakpoint
-- Persons/vehicles are live shared sources, not event snapshots. An edit through
-- a different live event must never silently rewrite an archive. Inserts remain
-- possible before a registration attaches its freshly created identity.
CREATE FUNCTION guard_archived_event_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner record; state text;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  -- Registration may refresh an already-identical source; no data is changed.
  IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  FOR owner IN
    SELECT e.organization_id,e.event_id FROM entry e
    WHERE TG_TABLE_NAME='vehicle' AND e.organization_id=OLD.organization_id
      AND (e.vehicle_id=OLD.id OR e.spare_vehicle_id=OLD.id)
    UNION
    SELECT g.organization_id,g.event_id FROM registration_group g
    WHERE TG_TABLE_NAME='person' AND g.organization_id=OLD.organization_id AND g.person_id=OLD.id
    UNION
    SELECT e.organization_id,e.event_id FROM entry e
    WHERE TG_TABLE_NAME='person' AND e.organization_id=OLD.organization_id AND e.driver_person_id=OLD.id
    ORDER BY 1,2
  LOOP
    SELECT status INTO state FROM event
      WHERE organization_id=owner.organization_id AND id=owner.event_id FOR SHARE;
    IF state = 'archived' THEN
      RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
CREATE TRIGGER archive_read_only BEFORE UPDATE OR DELETE ON person
  FOR EACH ROW EXECUTE FUNCTION guard_archived_event_identity();
--> statement-breakpoint
CREATE TRIGGER archive_read_only BEFORE UPDATE OR DELETE ON vehicle
  FOR EACH ROW EXECUTE FUNCTION guard_archived_event_identity();
