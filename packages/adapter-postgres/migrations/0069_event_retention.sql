CREATE TABLE "event_lifecycle_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_retention_correspondence" (
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"recipient" text NOT NULL,
	"template_key" text NOT NULL,
	"variables" jsonb NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"retain_until" timestamp with time zone NOT NULL,
	CONSTRAINT "event_retention_correspondence_organization_id_source_id_pk" PRIMARY KEY("organization_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "event_retention_object" (
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"claim_token" uuid,
	"claimed_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_retention_object_organization_id_object_id_pk" PRIMARY KEY("organization_id","object_id")
);
--> statement-breakpoint
CREATE TABLE "event_retention_state" (
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"health_erased_at" timestamp with time zone,
	"erased_at" timestamp with time zone,
	CONSTRAINT "event_retention_state_organization_id_event_id_pk" PRIMARY KEY("organization_id","event_id")
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "participant_retention_months" integer DEFAULT 12 NOT NULL;--> statement-breakpoint
ALTER TABLE "event_lifecycle_audit" ADD CONSTRAINT "event_lifecycle_audit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_correspondence" ADD CONSTRAINT "event_retention_correspondence_organization_id_event_id_event_organization_id_id_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_object" ADD CONSTRAINT "event_retention_object_organization_id_event_id_event_organization_id_id_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_state" ADD CONSTRAINT "event_retention_state_organization_id_event_id_event_organization_id_id_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_lifecycle_audit_scope_idx" ON "event_lifecycle_audit" USING btree ("organization_id","event_id","occurred_at");--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_participant_retention_check" CHECK ("organization"."participant_retention_months" between 3 and 36);
--> statement-breakpoint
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
