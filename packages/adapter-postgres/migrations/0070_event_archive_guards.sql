CREATE TABLE "retention_accounting_identity" (
	"organization_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"name" text NOT NULL,
	"street" text,
	"postal_code" text,
	"city" text,
	"retain_until" timestamp with time zone NOT NULL,
	CONSTRAINT "retention_accounting_identity_organization_id_invoice_id_pk" PRIMARY KEY("organization_id","invoice_id")
);
--> statement-breakpoint
ALTER TABLE "event_retention_correspondence" DROP CONSTRAINT "event_retention_correspondence_organization_id_event_id_event_organization_id_id_fk";
--> statement-breakpoint
ALTER TABLE "event_retention_object" DROP CONSTRAINT "event_retention_object_organization_id_event_id_event_organization_id_id_fk";
--> statement-breakpoint
ALTER TABLE "retention_accounting_identity" ADD CONSTRAINT "retention_accounting_identity_organization_id_invoice_id_invoice_organization_id_id_fk" FOREIGN KEY ("organization_id","invoice_id") REFERENCES "public"."invoice"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_correspondence" ADD CONSTRAINT "event_retention_correspondence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_object" ADD CONSTRAINT "event_retention_object_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;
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
