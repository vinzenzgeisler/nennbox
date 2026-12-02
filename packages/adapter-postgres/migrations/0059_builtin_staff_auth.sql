CREATE TABLE "staff_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"locale" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_account_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_account_status_check" CHECK ("staff_account"."status" in ('active', 'disabled')),
	CONSTRAINT "staff_account_email_check" CHECK ("staff_account"."email" = lower(btrim("staff_account"."email")) and length("staff_account"."email") > 0)
);
--> statement-breakpoint
CREATE TABLE "staff_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "staff_session_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "staff_session_hash_check" CHECK ("staff_session"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "staff_session_time_check" CHECK (isfinite("staff_session"."created_at") and isfinite("staff_session"."last_seen_at") and "staff_session"."created_at" <= "staff_session"."last_seen_at")
);
--> statement-breakpoint
CREATE TABLE "staff_email_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"outcome" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "staff_email_audit_action_check" CHECK ("staff_email_audit"."action" in ('request','redeem')),
	CONSTRAINT "staff_email_audit_outcome_check" CHECK ("staff_email_audit"."outcome" in ('accepted','rejected','limited')),
	CONSTRAINT "staff_email_audit_time_check" CHECK (isfinite("staff_email_audit"."occurred_at"))
);
--> statement-breakpoint
CREATE TABLE "staff_email_budget" (
	"lane" text NOT NULL,
	"key" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "staff_email_budget_lane_key_pk" PRIMARY KEY("lane","key"),
	CONSTRAINT "staff_email_budget_lane_check" CHECK ("staff_email_budget"."lane" in ('request-ip','request-email','verify-ip','verify-email')),
	CONSTRAINT "staff_email_budget_key_check" CHECK ("staff_email_budget"."key" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "staff_email_budget_count_check" CHECK ("staff_email_budget"."count" >= 0 and "staff_email_budget"."count" <= case "staff_email_budget"."lane" when 'request-ip' then 31 when 'request-email' then 6 when 'verify-ip' then 101 else 21 end),
	CONSTRAINT "staff_email_budget_time_check" CHECK (isfinite("staff_email_budget"."started_at"))
);
--> statement-breakpoint
CREATE TABLE "staff_email_challenge" (
	"email" text PRIMARY KEY NOT NULL,
	"id" text NOT NULL,
	"code_hash" text NOT NULL,
	"locale" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL,
	"consumed_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone,
	CONSTRAINT "staff_email_challenge_id_unique" UNIQUE("id"),
	CONSTRAINT "staff_email_challenge_email_check" CHECK ("staff_email_challenge"."email" = lower(btrim("staff_email_challenge"."email")) and length("staff_email_challenge"."email") > 0),
	CONSTRAINT "staff_email_challenge_id_check" CHECK ("staff_email_challenge"."id" ~ '^[A-Za-z0-9_-]{43}$'),
	CONSTRAINT "staff_email_challenge_hash_check" CHECK ("staff_email_challenge"."code_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "staff_email_challenge_locale_check" CHECK ("staff_email_challenge"."locale" in ('de','en')),
	CONSTRAINT "staff_email_challenge_attempts_check" CHECK ("staff_email_challenge"."attempts" between 0 and 5),
	CONSTRAINT "staff_email_challenge_time_check" CHECK (isfinite("staff_email_challenge"."created_at") and isfinite("staff_email_challenge"."expires_at") and "staff_email_challenge"."expires_at" = "staff_email_challenge"."created_at" + interval '10 minutes'
    and ("staff_email_challenge"."consumed_at" is null or (isfinite("staff_email_challenge"."consumed_at") and "staff_email_challenge"."consumed_at" >= "staff_email_challenge"."created_at" and "staff_email_challenge"."consumed_at" < "staff_email_challenge"."expires_at" and "staff_email_challenge"."attempts" > 0))
    and ("staff_email_challenge"."next_attempt_at" is null or (isfinite("staff_email_challenge"."next_attempt_at") and "staff_email_challenge"."next_attempt_at" >= "staff_email_challenge"."created_at" and "staff_email_challenge"."attempts" > 0))
    and ("staff_email_challenge"."consumed_at" is null or "staff_email_challenge"."next_attempt_at" is null))
);
--> statement-breakpoint
CREATE TABLE "staff_email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient" text NOT NULL,
	"challenge_id" text NOT NULL,
	"locale" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"idempotency_key" text NOT NULL,
	"sealed_code" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_email_outbox_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "staff_email_outbox_attempts_check" CHECK ("staff_email_outbox"."attempts" between 0 and 5),
	CONSTRAINT "staff_email_outbox_available_check" CHECK (isfinite("staff_email_outbox"."available_at")),
	CONSTRAINT "staff_email_outbox_locale_check" CHECK ("staff_email_outbox"."locale" in ('de','en')),
	CONSTRAINT "staff_email_outbox_id_check" CHECK ("staff_email_outbox"."challenge_id" ~ '^[A-Za-z0-9_-]{43}$' and "staff_email_outbox"."idempotency_key" = 'staff-email-code:' || "staff_email_outbox"."challenge_id"),
	CONSTRAINT "staff_email_outbox_envelope_check" CHECK ("staff_email_outbox"."sealed_code" ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{8}\.[A-Za-z0-9_-]{22}$'),
	CONSTRAINT "staff_email_outbox_time_check" CHECK (isfinite("staff_email_outbox"."expires_at"))
);
--> statement-breakpoint
ALTER TABLE "staff_session" ADD CONSTRAINT "staff_session_account_id_staff_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."staff_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_session_account_idx" ON "staff_session" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "staff_email_audit_time_idx" ON "staff_email_audit" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "staff_email_budget_started_idx" ON "staff_email_budget" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "staff_email_challenge_expiry_idx" ON "staff_email_challenge" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "staff_email_outbox_expiry_idx" ON "staff_email_outbox" USING btree ("expires_at");