ALTER TABLE entry ALTER CONSTRAINT entry_org_group_fk DEFERRABLE INITIALLY IMMEDIATE;

--> statement-breakpoint
-- Ordinary event data is immutable in archives. Only the transaction-scoped,
-- server-owned retention/erasure/delete paths can bypass this database guard.
CREATE FUNCTION guard_archived_event_data() RETURNS trigger LANGUAGE plpgsql AS $$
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
      eid := (data->>'event_id')::uuid;
      IF eid IS NULL AND data ? 'entry_id' THEN
        SELECT event_id INTO eid FROM entry WHERE organization_id = org AND id = (data->>'entry_id')::uuid;
      END IF;
      IF eid IS NULL AND data ? 'registration_group_id' THEN
        SELECT event_id INTO eid FROM registration_group WHERE organization_id = org AND id = (data->>'registration_group_id')::uuid;
      END IF;
      IF eid IS NULL AND data ? 'invoice_id' THEN
        SELECT event_id INTO eid FROM invoice WHERE organization_id = org AND id = (data->>'invoice_id')::uuid;
      END IF;
      SELECT status INTO state FROM event WHERE organization_id = org AND id = eid FOR SHARE;
      IF state = 'archived' THEN RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000'; END IF;
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['event','event_class','event_class_pricing_rule','registration_group','entry',
    'entry_passenger','entry_change_request','entry_document','event_entry_document_type',
    'event_consent_terms_audit','entry_note','entry_amount_adjustment','entry_status_category',
    'invoice','invoice_payment','timing_measurement','timing_result_version'] LOOP
    IF to_regclass(tab) IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER archive_read_only BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION guard_archived_event_data()', tab);
    END IF;
  END LOOP;
END $$;

--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['entry_status_dimension_value','event_entry_status_dimension_config',
    'entry_status_dimension_audit','event_entry_status_dimension_config_audit','entry_status_hints_audit',
    'event_print_settings','event_module','workbasket_configuration'] LOOP
    IF to_regclass(tab) IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER archive_read_only BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION guard_archived_event_data()', tab);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION guard_erased_event_participants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE data jsonb; eid uuid; health_erased boolean; personal_erased boolean;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN RETURN NEW; END IF;
  data := to_jsonb(NEW);
  eid := (data->>'event_id')::uuid;
  IF eid IS NULL AND data ? 'entry_id' THEN
    SELECT event_id INTO eid FROM entry WHERE organization_id = NEW.organization_id AND id = (data->>'entry_id')::uuid;
  END IF;
  -- Serialize the check with the worker's event claim before observing its phase marker.
  PERFORM id FROM event WHERE organization_id = NEW.organization_id AND id = eid FOR SHARE;
  SELECT health_erased_at IS NOT NULL, erased_at IS NOT NULL INTO health_erased, personal_erased
    FROM event_retention_state WHERE organization_id = NEW.organization_id AND event_id = eid;
  IF personal_erased THEN RAISE EXCEPTION 'Participant retention has elapsed' USING ERRCODE = '55000'; END IF;
  IF health_erased AND TG_TABLE_NAME = 'registration_form_draft' THEN
    RAISE EXCEPTION 'Health retention has elapsed' USING ERRCODE = '55000';
  END IF;
  IF health_erased AND (
    data->>'blood_group' IS NOT NULL OR data->>'emergency_contact_name' IS NOT NULL OR data->>'emergency_contact_phone' IS NOT NULL
    OR (data->>'field_key' IN ('bloodGroup','emergencyContact') AND
      (coalesce(data->'new_value','null'::jsonb) <> 'null'::jsonb OR coalesce(data->'old_value','null'::jsonb) <> 'null'::jsonb))
  ) THEN RAISE EXCEPTION 'Health retention has elapsed' USING ERRCODE = '55000'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['registration_group','entry_passenger','entry_change_request','entry_document','registration_form_upload','registration_form_draft'] LOOP
    EXECUTE format('CREATE TRIGGER retention_read_only BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION guard_erased_event_participants()', tab);
  END LOOP;
END $$;

--> statement-breakpoint
-- A claimed artifact job reserves its output object id before any bytes are
-- generated or uploaded, so crashed or erased jobs leave a durable cleanup intent.
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_object_metadata_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_object_metadata_check CHECK (
  (status = 'ready' AND object_id IS NOT NULL AND sha256 IS NOT NULL AND content_type IS NOT NULL)
  OR (status = 'processing' AND sha256 IS NULL AND content_type IS NULL)
  OR (status NOT IN ('ready','processing') AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL)
  OR (status = 'ready' AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL
    AND coalesce(expires_at, created_at + interval '24 hours') <= now())
);
