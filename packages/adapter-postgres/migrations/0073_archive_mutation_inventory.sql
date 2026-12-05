-- Complete the operational mutation inventory. Delivery queues, artifact generation,
-- derived workbasket caches/invalidation logs and retention bookkeeping deliberately
-- remain writable: these implement reads, delivery or privileged maintenance.
-- Accounting (payments, provider events, refunds and their audit) also remains
-- bookable: money arriving after archival must never be rejected. Portal security
-- operations (revoking a session/link, logout audit) must always work as well.
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'entry_workflow_revision','entry_workflow_current','entry_workflow_audit',
    'entry_audit_event','entry_data_audit_event','entry_admin_action_audit_event',
    'entry_document_audit','timing_audit',
    'entry_passenger_link','entry_passenger_consent_evidence',
    'public_entry_submission','registration_group_email_verification','consent_evidence',
    'registration_form_config_audit','registration_form_draft','registration_form_upload',
    'event_public_registration_rate_limit_override','public_registration_rate_limit_override_audit',
    'event_waitlist_settings','start_number_range','entry_start_number_claim',
    'message_template','message_campaign','message_campaign_recipient','message_campaign_audit',
    'module_activation_audit'
  ] LOOP
    PERFORM install_archive_guard(tab);
  END LOOP;
END $$;
--> statement-breakpoint
-- Portal bookkeeping on archived events: no new links/sessions, no consumption,
-- but revoking a link/session (and its logout audit row) is a security operation
-- that must keep working. Exactly those updates are exempt.
CREATE FUNCTION guard_archived_portal_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN RETURN NEW; END IF;
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
    AND (to_jsonb(NEW) - 'revoked_at') = (to_jsonb(OLD) - 'revoked_at') THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM event WHERE organization_id = OLD.organization_id
      AND id IN (OLD.event_id, NEW.event_id) AND status = 'archived' FOR SHARE) THEN
    RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['driver_portal_link','driver_portal_session'] LOOP
    EXECUTE format('CREATE TRIGGER archive_read_only_ins AFTER INSERT ON %I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data()', tab);
    EXECUTE format('CREATE TRIGGER archive_read_only_del AFTER DELETE ON %I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data()', tab);
    EXECUTE format('CREATE TRIGGER archive_read_only BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION guard_archived_portal_update()', tab);
  END LOOP;
END $$;
--> statement-breakpoint
-- The audit table only accepts 'logout' (CHECK): inserting it is the revocation
-- record and stays possible; rewriting or deleting history does not.
CREATE TRIGGER archive_read_only_upd AFTER UPDATE ON driver_portal_audit_event
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data();
CREATE TRIGGER archive_read_only_del AFTER DELETE ON driver_portal_audit_event
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data();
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
