ALTER TABLE entry ADD COLUMN waiver_received boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE event_print_settings (
  organization_id uuid NOT NULL,
  event_id uuid NOT NULL,
  waiver_text text NOT NULL,
  stations jsonb NOT NULL,
  fields jsonb NOT NULL,
  PRIMARY KEY (organization_id, event_id),
  CONSTRAINT event_print_settings_event_fk FOREIGN KEY (organization_id, event_id)
    REFERENCES event (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT event_print_settings_stations_check CHECK (
    jsonb_typeof(stations) = 'array'
    AND stations <@ '["paperwork","technical","transponder"]'::jsonb
  ),
  CONSTRAINT event_print_settings_fields_check CHECK (
    jsonb_typeof(fields) = 'array'
    AND fields <@ '["startNumber","class","vehicle","driver","orgaCode"]'::jsonb
  )
);
--> statement-breakpoint
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_kind_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_kind_check
  CHECK (kind IN ('confirmation_pdf','entries_csv','waiver_pdf','stamp_card_pdf'));
--> statement-breakpoint
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_kind_scope_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_kind_scope_check CHECK (
  (kind = 'confirmation_pdf' AND registration_group_id IS NOT NULL)
  OR (kind IN ('entries_csv','waiver_pdf','stamp_card_pdf') AND registration_group_id IS NULL)
);
