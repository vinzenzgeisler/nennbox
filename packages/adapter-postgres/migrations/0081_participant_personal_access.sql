CREATE TABLE "participant_mail_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"registration_group_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "participant_mail_token_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "participant_step_up_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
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
ALTER TABLE "driver_portal_session" ADD COLUMN "source" text DEFAULT 'magic-link' NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_portal_session" ADD COLUMN "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "driver_portal_session" ADD COLUMN "step_up_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ALTER COLUMN "session_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "participant_mail_token" ADD CONSTRAINT "participant_mail_token_organization_id_event_id_registration_group_id_registration_group_organization_id_event_id_id_fk" FOREIGN KEY ("organization_id","event_id","registration_group_id") REFERENCES "public"."registration_group"("organization_id","event_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "participant_mail_token_group_idx" ON "participant_mail_token" USING btree ("organization_id","registration_group_id");--> statement-breakpoint
-- Personal mail tokens freeze with the event: no mints on an archived event.
-- Revoking a token ("überall abmelden", office revocation) is a security
-- operation that must keep working, so exactly those updates stay exempt.
CREATE TRIGGER "archive_read_only_ins" AFTER INSERT ON "participant_mail_token" REFERENCING NEW TABLE AS "new_rows" FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data();--> statement-breakpoint
CREATE TRIGGER "archive_read_only" BEFORE UPDATE ON "participant_mail_token" FOR EACH ROW EXECUTE FUNCTION guard_archived_portal_update();--> statement-breakpoint
CREATE TRIGGER "archive_read_only_del" AFTER DELETE ON "participant_mail_token" REFERENCING OLD TABLE AS "old_rows" FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data();--> statement-breakpoint
CREATE INDEX "participant_step_up_code_session_idx" ON "participant_step_up_code" USING btree ("organization_id","session_id");--> statement-breakpoint
CREATE INDEX "driver_portal_session_group_idx" ON "driver_portal_session" USING btree ("organization_id","registration_group_id");--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_template_key_check" CHECK ("email_outbox"."template_key" in ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed','driver-portal-stepup'));--> statement-breakpoint
ALTER TABLE "email_template_version" ADD CONSTRAINT "email_template_version_key_check" CHECK ("email_template_version"."template_key" in ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed','driver-portal-stepup'));--> statement-breakpoint
ALTER TABLE "driver_portal_audit_event" ADD CONSTRAINT "driver_portal_audit_action_check" CHECK ("driver_portal_audit_event"."action" in ('logout','logout-all','redeem','revoke','step-up-request','step-up-confirm'));--> statement-breakpoint
ALTER TABLE "driver_portal_session" ADD CONSTRAINT "driver_portal_session_source_check" CHECK ("driver_portal_session"."source" in ('magic-link','mail-link'));
