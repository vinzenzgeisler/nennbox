ALTER TABLE participant_memory_consent ADD COLUMN retention_days integer;
--> statement-breakpoint
UPDATE participant_memory_consent c
SET retention_days = COALESCE(
  (SELECT s.retention_days FROM participant_memory_setting s WHERE s.organization_id = c.organization_id),
  730
);
--> statement-breakpoint
ALTER TABLE participant_memory_consent ALTER COLUMN retention_days SET DEFAULT 730;
ALTER TABLE participant_memory_consent ALTER COLUMN retention_days SET NOT NULL;
ALTER TABLE participant_memory_consent ADD CONSTRAINT participant_memory_consent_retention_check CHECK (retention_days BETWEEN 365 AND 1095);
