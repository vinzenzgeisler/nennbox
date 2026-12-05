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
ALTER TABLE "retention_accounting_identity" ADD CONSTRAINT "retention_accounting_identity_organization_id_invoice_id_invoice_organization_id_id_fk" FOREIGN KEY ("organization_id","invoice_id") REFERENCES "public"."invoice"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_correspondence" ADD CONSTRAINT "event_retention_correspondence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_object" ADD CONSTRAINT "event_retention_object_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_retention_state" ADD CONSTRAINT "event_retention_state_organization_id_event_id_event_organization_id_id_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_lifecycle_audit_scope_idx" ON "event_lifecycle_audit" USING btree ("organization_id","event_id","occurred_at");--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_participant_retention_check" CHECK ("organization"."participant_retention_months" between 3 and 36);