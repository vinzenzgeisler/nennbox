CREATE TABLE "driver_portal_audit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"registration_group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_portal_audit_action_check" CHECK ("driver_portal_audit_event"."action" in ('logout'))
);
--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ADD CONSTRAINT "driver_portal_audit_group_fk" FOREIGN KEY ("organization_id","event_id","registration_group_id") REFERENCES "public"."registration_group"("organization_id","event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "driver_portal_audit_group_idx" ON "driver_portal_audit_event" USING btree ("organization_id","registration_group_id","occurred_at");