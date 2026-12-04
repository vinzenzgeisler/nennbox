-- Änderungsrecht je Feld (#14, #21): Anfragen der Teilnehmer, die das Büro freigibt,
-- und Ablösung der alten "korrigierbaren Angaben" (event_driver_portal_field).
-- Hand-bereinigt gegenüber der Generator-Ausgabe: Die Snapshots 0062-0065 fehlen im Repository,
-- darum würde der Generator dort bereits angewendete Änderungen erneut ausgeben.
CREATE TABLE "entry_change_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"field_key" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_by" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	CONSTRAINT "entry_change_request_status_check" CHECK ("entry_change_request"."status" in ('pending','accepted','rejected','withdrawn')),
	CONSTRAINT "entry_change_request_decision_check" CHECK (("entry_change_request"."status" = 'pending') = ("entry_change_request"."decided_at" is null) or "entry_change_request"."status" = 'withdrawn')
);
--> statement-breakpoint
ALTER TABLE "entry_change_request" ADD CONSTRAINT "entry_change_request_entry_fk" FOREIGN KEY ("organization_id","entry_id") REFERENCES "public"."entry"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entry_change_request_open_unique" ON "entry_change_request" USING btree ("organization_id","entry_id","field_key") WHERE "entry_change_request"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "entry_change_request_event_idx" ON "entry_change_request" USING btree ("organization_id","event_id","status","requested_at");--> statement-breakpoint
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_template_key_check;--> statement-breakpoint
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_template_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided'));--> statement-breakpoint
ALTER TABLE email_template_version DROP CONSTRAINT email_template_version_key_check;--> statement-breakpoint
ALTER TABLE email_template_version ADD CONSTRAINT email_template_version_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided'));--> statement-breakpoint
-- Data: an event that released fields in the old portal list keeps exactly those as "free" and
-- locks the other formerly editable fields; events without a list get the new defaults.
-- Each change is journaled in the form configuration audit.
DO $$
DECLARE
  source record;
  next_config jsonb;
BEGIN
  FOR source IN
    SELECT e.organization_id, e.id AS event_id, e.registration_form_config AS config
    FROM event e
    WHERE EXISTS (SELECT 1 FROM event_driver_portal_field f WHERE f.organization_id = e.organization_id AND f.event_id = e.id)
    FOR UPDATE OF e
  LOOP
    SELECT jsonb_set(
      coalesce(source.config, '{}'::jsonb),
      '{changeRights}',
      coalesce(source.config -> 'changeRights', '{}'::jsonb) || jsonb_object_agg(k.key, CASE WHEN EXISTS (
          SELECT 1 FROM event_driver_portal_field f
          WHERE f.organization_id = source.organization_id AND f.event_id = source.event_id
            AND (f.field_key = k.key
              OR (k.key = 'emergencyContact' AND f.field_key IN ('emergencyContactName','emergencyContactPhone')))
        ) THEN 'free' ELSE 'locked' END)
    ) INTO next_config
    FROM (VALUES ('phone'),('street'),('postalCode'),('city'),('emergencyContact'),('licenseNumber')) AS k(key);
    INSERT INTO registration_form_config_audit (organization_id, event_id, actor, before_config, after_config)
    VALUES (source.organization_id, source.event_id, 'migration:0067_entry_change_requests', source.config, next_config);
    UPDATE event SET registration_form_config = next_config
    WHERE organization_id = source.organization_id AND id = source.event_id;
  END LOOP;
END $$;--> statement-breakpoint
DROP TABLE event_driver_portal_field;
