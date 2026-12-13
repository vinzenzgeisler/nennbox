CREATE TABLE "staff_passkey_challenge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"account_id" uuid,
	"purpose" text NOT NULL,
	"challenge" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "staff_passkey_challenge_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "staff_passkey_challenge_purpose_check" CHECK ("staff_passkey_challenge"."purpose" in ('register','authenticate') and ("staff_passkey_challenge"."purpose" = 'authenticate' or "staff_passkey_challenge"."account_id" is not null)),
	CONSTRAINT "staff_passkey_challenge_hash_check" CHECK ("staff_passkey_challenge"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "staff_passkey_challenge_value_check" CHECK ("staff_passkey_challenge"."challenge" ~ '^[A-Za-z0-9_-]{20,128}$'),
	CONSTRAINT "staff_passkey_challenge_time_check" CHECK (isfinite("staff_passkey_challenge"."created_at") and isfinite("staff_passkey_challenge"."expires_at") and "staff_passkey_challenge"."expires_at" = "staff_passkey_challenge"."created_at" + interval '5 minutes'
    and ("staff_passkey_challenge"."consumed_at" is null or (isfinite("staff_passkey_challenge"."consumed_at") and "staff_passkey_challenge"."consumed_at" >= "staff_passkey_challenge"."created_at" and "staff_passkey_challenge"."consumed_at" < "staff_passkey_challenge"."expires_at")))
);
--> statement-breakpoint
CREATE TABLE "staff_passkey" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"transports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"name" text NOT NULL,
	"device_type" text NOT NULL,
	"backed_up" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "staff_passkey_credential_id_unique" UNIQUE("credential_id"),
	CONSTRAINT "staff_passkey_credential_check" CHECK ("staff_passkey"."credential_id" ~ '^[A-Za-z0-9_-]+$' and length("staff_passkey"."credential_id") between 1 and 1024 and length("staff_passkey"."public_key") > 0),
	CONSTRAINT "staff_passkey_name_check" CHECK (length(btrim("staff_passkey"."name")) between 1 and 100),
	CONSTRAINT "staff_passkey_device_check" CHECK ("staff_passkey"."device_type" in ('singleDevice','multiDevice')),
	CONSTRAINT "staff_passkey_counter_check" CHECK ("staff_passkey"."counter" >= 0),
	CONSTRAINT "staff_passkey_time_check" CHECK (isfinite("staff_passkey"."created_at") and ("staff_passkey"."last_used_at" is null or (isfinite("staff_passkey"."last_used_at") and "staff_passkey"."last_used_at" >= "staff_passkey"."created_at")))
);
--> statement-breakpoint
ALTER TABLE "staff_email_audit" DROP CONSTRAINT "staff_email_audit_action_check";--> statement-breakpoint
ALTER TABLE "staff_session" ADD COLUMN "user_agent" text;--> statement-breakpoint
ALTER TABLE "staff_passkey_challenge" ADD CONSTRAINT "staff_passkey_challenge_account_id_staff_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."staff_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_passkey" ADD CONSTRAINT "staff_passkey_account_id_staff_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."staff_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_passkey_challenge_expiry_idx" ON "staff_passkey_challenge" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "staff_passkey_account_idx" ON "staff_passkey" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "staff_session" ADD CONSTRAINT "staff_session_user_agent_check" CHECK ("staff_session"."user_agent" is null or length("staff_session"."user_agent") between 1 and 300);--> statement-breakpoint
ALTER TABLE "staff_email_audit" ADD CONSTRAINT "staff_email_audit_action_check" CHECK ("staff_email_audit"."action" in ('request','redeem','session-issued','session-revoked','setup-claimed','passkey-registered','passkey-renamed','passkey-removed','passkey-authenticated','passkey-rejected'));