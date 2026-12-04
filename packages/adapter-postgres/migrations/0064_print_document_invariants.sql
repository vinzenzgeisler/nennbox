-- Preserve receipt values from installations that already applied 0063.
INSERT INTO entry_status_dimension_audit (organization_id,event_id,entry_id,dimension,from_value,to_value,actor,reason)
SELECT e.organization_id,e.event_id,e.id,'waiver',coalesce(w.value,'f_pending'),'f_signed','migration','Consolidate paper waiver receipt'
FROM entry e LEFT JOIN entry_status_dimension_value w ON w.organization_id=e.organization_id AND w.entry_id=e.id AND w.dimension='waiver'
WHERE e.waiver_received AND coalesce(w.value,'f_pending') NOT IN ('f_signed','bf_signed');
--> statement-breakpoint
INSERT INTO entry_status_dimension_value (organization_id,event_id,entry_id,dimension,value)
SELECT organization_id,event_id,id,'waiver','f_signed' FROM entry WHERE waiver_received
ON CONFLICT (organization_id,entry_id,dimension) DO UPDATE SET value='f_signed',updated_at=now()
WHERE entry_status_dimension_value.value NOT IN ('f_signed','bf_signed');
--> statement-breakpoint
ALTER TABLE entry DROP COLUMN waiver_received;
--> statement-breakpoint
UPDATE event_print_settings SET waiver_text='Haftverzicht {verein} / {veranstaltung}' WHERE btrim(waiver_text)='';
--> statement-breakpoint
UPDATE event_print_settings SET stations='["paperwork","technical","transponder"]'::jsonb WHERE jsonb_array_length(stations)=0;
--> statement-breakpoint
UPDATE event_print_settings SET fields='["startNumber","class","vehicle","driver","orgaCode"]'::jsonb WHERE jsonb_array_length(fields)=0;
--> statement-breakpoint
UPDATE event_print_settings SET stations=(SELECT jsonb_agg(value ORDER BY first_index) FROM (SELECT value,min(ordinality) first_index FROM jsonb_array_elements(stations) WITH ORDINALITY GROUP BY value) unique_values), fields=(SELECT jsonb_agg(value ORDER BY first_index) FROM (SELECT value,min(ordinality) first_index FROM jsonb_array_elements(fields) WITH ORDINALITY GROUP BY value) unique_values);
--> statement-breakpoint
ALTER TABLE event_print_settings ADD CONSTRAINT event_print_settings_text_check CHECK (length(btrim(waiver_text)) > 0);
--> statement-breakpoint
ALTER TABLE event_print_settings ADD CONSTRAINT event_print_settings_stations_nonempty_unique CHECK (jsonb_array_length(stations) > 0 AND jsonb_array_length(stations) = (CASE WHEN stations ? 'paperwork' THEN 1 ELSE 0 END + CASE WHEN stations ? 'technical' THEN 1 ELSE 0 END + CASE WHEN stations ? 'transponder' THEN 1 ELSE 0 END));
--> statement-breakpoint
ALTER TABLE event_print_settings ADD CONSTRAINT event_print_settings_fields_nonempty_unique CHECK (jsonb_array_length(fields) > 0 AND jsonb_array_length(fields) = (CASE WHEN fields ? 'startNumber' THEN 1 ELSE 0 END + CASE WHEN fields ? 'class' THEN 1 ELSE 0 END + CASE WHEN fields ? 'vehicle' THEN 1 ELSE 0 END + CASE WHEN fields ? 'driver' THEN 1 ELSE 0 END + CASE WHEN fields ? 'orgaCode' THEN 1 ELSE 0 END));

--> statement-breakpoint
-- Ready jobs retain their audit/status history after expired bytes are removed.
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_object_metadata_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_object_metadata_check CHECK (
  (status = 'ready' AND object_id IS NOT NULL AND sha256 IS NOT NULL AND content_type IS NOT NULL)
  OR (status <> 'ready' AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL)
  OR (status = 'ready' AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL
    AND coalesce(expires_at, created_at + interval '24 hours') <= now())
);
