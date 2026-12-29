-- Null marks a legacy consent, not unlimited retention. Runtime resolves its existing
-- effective deployment/organization period and freezes it before a settings change.
ALTER TABLE participant_memory_consent ADD COLUMN retention_days integer;
--> statement-breakpoint
ALTER TABLE participant_memory_consent ADD CONSTRAINT participant_memory_consent_retention_check CHECK (retention_days IS NULL OR retention_days BETWEEN 365 AND 1095);
