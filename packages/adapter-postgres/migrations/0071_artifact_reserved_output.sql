-- A claimed artifact job reserves its output object id before any bytes are
-- generated or uploaded, so crashed or erased jobs leave a durable cleanup intent.
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_object_metadata_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_object_metadata_check CHECK (
  (status = 'ready' AND object_id IS NOT NULL AND sha256 IS NOT NULL AND content_type IS NOT NULL)
  OR (status = 'processing' AND sha256 IS NULL AND content_type IS NULL)
  OR (status NOT IN ('ready','processing') AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL)
  OR (status = 'ready' AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL
    AND coalesce(expires_at, created_at + interval '24 hours') <= now())
);
