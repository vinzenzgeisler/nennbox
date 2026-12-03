ALTER TABLE "staff_email_audit" DROP CONSTRAINT "staff_email_audit_action_check";--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD CONSTRAINT "staff_email_audit_action_check" CHECK ("staff_email_audit"."action" in ('request','redeem','session-issued','session-revoked','setup-claimed'));