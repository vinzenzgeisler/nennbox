CREATE TABLE dismissed_duplicate_pair (
 organization_id uuid NOT NULL, event_id uuid NOT NULL,
 left_entry_id uuid NOT NULL, right_entry_id uuid NOT NULL,
 actor text NOT NULL CONSTRAINT dismissed_duplicate_pair_actor CHECK (length(trim(actor)) > 0), created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT dismissed_duplicate_pair_pk PRIMARY KEY (organization_id,event_id,left_entry_id,right_entry_id),
 CONSTRAINT dismissed_duplicate_pair_order CHECK (left_entry_id < right_entry_id),
 CONSTRAINT dismissed_duplicate_pair_entry_0_fk FOREIGN KEY (organization_id,event_id,left_entry_id) REFERENCES entry(organization_id,event_id,id) ON DELETE CASCADE,
 CONSTRAINT dismissed_duplicate_pair_entry_1_fk FOREIGN KEY (organization_id,event_id,right_entry_id) REFERENCES entry(organization_id,event_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE dismissed_duplicate_pair ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY dismissed_duplicate_pair_tenant ON dismissed_duplicate_pair
 USING (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid)
 WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true),'')::uuid);
--> statement-breakpoint
SELECT install_archive_guard('dismissed_duplicate_pair');
--> statement-breakpoint
CREATE TRIGGER workbasket_invalidate AFTER INSERT OR UPDATE OR DELETE ON dismissed_duplicate_pair
 FOR EACH ROW EXECUTE FUNCTION invalidate_workbasket();
