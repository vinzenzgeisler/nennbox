CREATE TABLE "membership_event_scope" (
	"organization_id" uuid NOT NULL,
	"user_identity_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "membership_event_scope_organization_id_user_identity_id_event_id_pk" PRIMARY KEY("organization_id","user_identity_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "team_invitation_event" (
	"organization_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "team_invitation_event_organization_id_invitation_id_event_id_pk" PRIMARY KEY("organization_id","invitation_id","event_id")
);
--> statement-breakpoint
ALTER TABLE "team_invitation" ADD COLUMN "scope_kind" text DEFAULT 'organization' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_event_scope" ADD CONSTRAINT "membership_event_scope_member_fk" FOREIGN KEY ("organization_id","user_identity_id") REFERENCES "public"."organization_membership"("organization_id","user_identity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_event_scope" ADD CONSTRAINT "membership_event_scope_event_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invitation" ADD CONSTRAINT "team_invitation_org_id_unique" UNIQUE("organization_id","id");
--> statement-breakpoint
ALTER TABLE "team_invitation_event" ADD CONSTRAINT "team_invitation_event_invitation_fk" FOREIGN KEY ("organization_id","invitation_id") REFERENCES "public"."team_invitation"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invitation_event" ADD CONSTRAINT "team_invitation_event_event_fk" FOREIGN KEY ("organization_id","event_id") REFERENCES "public"."event"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invitation" ADD CONSTRAINT "team_invitation_scope_kind_check" CHECK ("team_invitation"."scope_kind" in ('organization','event'));
--> statement-breakpoint
ALTER TABLE membership_event_scope ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY membership_event_scope_tenant ON membership_event_scope
 USING (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid)
 WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid);
--> statement-breakpoint
ALTER TABLE team_invitation_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_invitation_event_tenant ON team_invitation_event
 USING (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid)
 WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid);

--> statement-breakpoint
SELECT install_archive_guard('membership_event_scope');
--> statement-breakpoint
SELECT install_archive_guard('team_invitation_event');
