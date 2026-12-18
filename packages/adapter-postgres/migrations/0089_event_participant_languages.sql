-- Existing events and registration data retain their DE/EN compatibility.
ALTER TABLE event ADD COLUMN languages jsonb NOT NULL DEFAULT '["de","en"]'::jsonb;
ALTER TABLE event ADD CONSTRAINT event_languages_check CHECK (jsonb_typeof(languages) = 'array' AND jsonb_array_length(languages) BETWEEN 1 AND 4 AND languages <@ '["de","en","cs","pl"]'::jsonb AND jsonb_array_length(languages) = (CASE WHEN languages ? 'de' THEN 1 ELSE 0 END + CASE WHEN languages ? 'en' THEN 1 ELSE 0 END + CASE WHEN languages ? 'cs' THEN 1 ELSE 0 END + CASE WHEN languages ? 'pl' THEN 1 ELSE 0 END));
ALTER TABLE event ADD COLUMN translations jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(translations) = 'object');
ALTER TABLE event_class ADD COLUMN translations jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(translations) = 'object');
ALTER TABLE entry_passenger DROP CONSTRAINT entry_passenger_language_check;
ALTER TABLE entry_passenger ADD CONSTRAINT entry_passenger_language_check CHECK (language IN ('de','en','cs','pl'));
ALTER TABLE organization_legal_text ADD COLUMN language text NOT NULL DEFAULT 'de' CHECK (language IN ('de','en','cs','pl'));
