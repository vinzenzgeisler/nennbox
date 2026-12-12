CREATE TABLE "participant_email_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"registration_group_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"email" text NOT NULL,
	"old_email" text NOT NULL,
	"locale" text DEFAULT 'de' NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "email_outbox" DROP CONSTRAINT "email_outbox_template_key_check";--> statement-breakpoint
ALTER TABLE "email_template_version" DROP CONSTRAINT "email_template_version_key_check";--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" DROP CONSTRAINT "driver_portal_audit_action_check";--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ADD COLUMN "actor" text;--> statement-breakpoint
ALTER TABLE "participant_email_change" ADD CONSTRAINT "participant_email_change_organization_id_event_id_registration_group_id_registration_group_organization_id_event_id_id_fk" FOREIGN KEY ("organization_id","event_id","registration_group_id") REFERENCES "public"."registration_group"("organization_id","event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_email_change" ADD CONSTRAINT "participant_email_change_organization_id_session_id_driver_portal_session_organization_id_id_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."driver_portal_session"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "participant_email_change_group_idx" ON "participant_email_change" USING btree ("organization_id","registration_group_id","created_at");--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_template_key_check" CHECK ("email_outbox"."template_key" in ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed','driver-portal-stepup','driver-portal-challenge-lock','driver-portal-email-change','driver-portal-email-changed'));--> statement-breakpoint
ALTER TABLE "email_template_version" ADD CONSTRAINT "email_template_version_key_check" CHECK ("email_template_version"."template_key" in ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed','driver-portal-stepup','driver-portal-challenge-lock','driver-portal-email-change','driver-portal-email-changed'));--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ADD CONSTRAINT "driver_portal_audit_actor_check" CHECK ("driver_portal_audit_event"."actor" is null or length(trim("driver_portal_audit_event"."actor")) > 0);--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ADD CONSTRAINT "driver_portal_audit_action_check" CHECK ("driver_portal_audit_event"."action" in ('logout','logout-all','redeem','revoke','step-up-request','step-up-confirm','step-up-fail','challenge-confirm','challenge-fail','challenge-lock'));
--> statement-breakpoint
SELECT install_archive_guard('participant_email_change');

--> statement-breakpoint
CREATE INDEX "participant_email_change_org_expiry_idx" ON "participant_email_change" USING btree ("organization_id","expires_at");

--> statement-breakpoint
CREATE INDEX "participant_step_up_code_org_expiry_idx" ON "participant_step_up_code" USING btree ("organization_id","expires_at");

--> statement-breakpoint
CREATE INDEX "driver_portal_session_org_expiry_idx" ON "driver_portal_session" USING btree ("organization_id","expires_at");

--> statement-breakpoint
CREATE INDEX "participant_mail_token_org_expiry_idx" ON "participant_mail_token" USING btree ("organization_id","expires_at");
