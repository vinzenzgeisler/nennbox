CREATE TABLE "staff_password" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "staff_password_hash_check" CHECK ("staff_password"."password_hash" like '$argon2id$%' and length("staff_password"."password_hash") between 80 and 256),
	CONSTRAINT "staff_password_time_check" CHECK (isfinite("staff_password"."changed_at"))
);
--> statement-breakpoint
ALTER TABLE "staff_email_audit" DROP CONSTRAINT "staff_email_audit_action_check";--> statement-breakpoint
ALTER TABLE "staff_password" ADD CONSTRAINT "staff_password_account_id_staff_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."staff_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD CONSTRAINT "staff_email_audit_action_check" CHECK ("staff_email_audit"."action" in ('request','redeem','session-issued','session-revoked','setup-claimed','passkey-registered','passkey-renamed','passkey-removed','passkey-authenticated','passkey-rejected','step-up-proven','password-authenticated','password-rejected','password-changed','password-reset'));