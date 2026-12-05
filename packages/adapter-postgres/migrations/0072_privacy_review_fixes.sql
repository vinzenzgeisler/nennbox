-- Fenced durable hard-delete cleanup claims.
ALTER TABLE registration_upload_cleanup ADD COLUMN claim_token uuid;
--> statement-breakpoint
-- Consent identifies its person independently of mutable event lookups.
ALTER TABLE participant_memory_consent ADD COLUMN owner_person_id uuid;
ALTER TABLE participant_memory_consent ADD COLUMN last_used_at timestamptz NOT NULL DEFAULT now();
UPDATE participant_memory_consent SET last_used_at = granted_at;
--> statement-breakpoint
-- Existing open consents keep working where their person is unambiguous: the
-- consent belongs to exactly one identified (non-deleted) person of the same
-- organization whose own address it is. Everything else cannot be linked to a
-- person and is closed together with its stored copies (ambiguous address shared
-- by several persons, or no person at all). Only these are purged.
UPDATE participant_memory_consent c SET owner_person_id = o.person_id
FROM (
  SELECT c2.id AS consent_id, (array_agg(p.id))[1] AS person_id
  FROM participant_memory_consent c2
  JOIN person p ON p.organization_id = c2.organization_id AND p.deleted_at IS NULL
    AND lower(trim(coalesce(p.email_normalized, p.email))) = c2.email
  WHERE c2.revoked_at IS NULL
  GROUP BY c2.id HAVING count(*) = 1
) o
WHERE o.consent_id = c.id;
--> statement-breakpoint
DELETE FROM participant_memory_profile d USING participant_memory_consent c
  WHERE c.revoked_at IS NULL AND c.owner_person_id IS NULL
    AND d.organization_id = c.organization_id AND d.email = c.email;
DELETE FROM participant_memory_vehicle d USING participant_memory_consent c
  WHERE c.revoked_at IS NULL AND c.owner_person_id IS NULL
    AND d.organization_id = c.organization_id AND d.email = c.email;
DELETE FROM participant_memory_document d USING participant_memory_consent c
  WHERE c.revoked_at IS NULL AND c.owner_person_id IS NULL
    AND d.organization_id = c.organization_id AND d.email = c.email;
UPDATE participant_memory_consent SET revoked_at = now(), revoked_reason = 'superseded', email = NULL
  WHERE revoked_at IS NULL AND owner_person_id IS NULL;
--> statement-breakpoint
-- Existing snapshots cannot be retroactively certified as issuance-time evidence.
ALTER TABLE retention_accounting_identity ADD COLUMN IF NOT EXISTS captured_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE retention_accounting_identity ADD COLUMN IF NOT EXISTS capture_source text NOT NULL DEFAULT 'legacy-backfill';
ALTER TABLE retention_accounting_identity ALTER COLUMN capture_source SET DEFAULT 'issuance';

-- Best available legacy evidence only; never overwrite a previously captured snapshot,
-- and never recreate identity for an already-erased/expired invoice.
INSERT INTO retention_accounting_identity
  (organization_id,invoice_id,name,street,postal_code,city,retain_until,capture_source)
SELECT i.organization_id,i.id,concat_ws(' ',p.first_name,p.last_name),g.street,g.postal_code,g.city,
  (date_trunc('year',i.created_at AT TIME ZONE 'UTC') + interval '11 years') AT TIME ZONE 'UTC',
  'legacy-backfill'
FROM invoice i
JOIN registration_group g ON g.organization_id=i.organization_id AND g.id=i.registration_group_id
JOIN person p ON p.organization_id=g.organization_id AND p.id=g.person_id
WHERE (date_trunc('year',i.created_at AT TIME ZONE 'UTC') + interval '11 years') AT TIME ZONE 'UTC' > now()
  AND NOT EXISTS (SELECT 1 FROM event_retention_state r
    WHERE r.organization_id=i.organization_id AND r.event_id=i.event_id AND r.erased_at IS NOT NULL)
ON CONFLICT DO NOTHING;

-- This application's invoice addressee is the registration group's contracting
-- person, not entry.driver_person_id (which may identify a different driver).
CREATE OR REPLACE FUNCTION capture_invoice_payer_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO retention_accounting_identity
    (organization_id,invoice_id,name,street,postal_code,city,retain_until,captured_at,capture_source)
  SELECT NEW.organization_id,NEW.id,concat_ws(' ',p.first_name,p.last_name),g.street,g.postal_code,g.city,
    (date_trunc('year',NEW.created_at AT TIME ZONE 'UTC') + interval '11 years') AT TIME ZONE 'UTC',
    now(),'issuance'
  FROM registration_group g
  JOIN person p ON p.organization_id=g.organization_id AND p.id=g.person_id
  WHERE g.organization_id=NEW.organization_id AND g.id=NEW.registration_group_id
    AND (date_trunc('year',NEW.created_at AT TIME ZONE 'UTC') + interval '11 years') AT TIME ZONE 'UTC' > now()
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS invoice_payer_identity_snapshot ON invoice;
CREATE TRIGGER invoice_payer_identity_snapshot AFTER INSERT ON invoice
  FOR EACH ROW EXECUTE FUNCTION capture_invoice_payer_identity();

-- Repair financial letters already captured by the earlier unrestricted copier.
UPDATE event_retention_correspondence SET variables = jsonb_strip_nulls(jsonb_build_object(
  'amount', CASE WHEN jsonb_typeof(variables->'amount')='string' THEN variables->'amount' END,
  'paymentReference', CASE WHEN jsonb_typeof(variables->'paymentReference')='string' THEN variables->'paymentReference' END,
  'recipientName', CASE WHEN jsonb_typeof(variables->'recipientName')='string' THEN variables->'recipientName' END,
  'eventName', CASE WHEN jsonb_typeof(variables->'eventName')='string' THEN variables->'eventName' END
));

--> statement-breakpoint
-- A legacy organization value cannot disable or extend the mandatory memory cap.
UPDATE participant_memory_setting SET retention_days = greatest(365,least(1095,retention_days))
  WHERE retention_days IS NOT NULL;
ALTER TABLE participant_memory_setting DROP CONSTRAINT participant_memory_setting_retention_check;
ALTER TABLE participant_memory_setting ADD CONSTRAINT participant_memory_setting_retention_check
  CHECK (retention_days IS NULL OR retention_days BETWEEN 365 AND 1095);

--> statement-breakpoint
-- No separate health-memory or third-party memory consent exists.
UPDATE participant_memory_profile SET blood_group = NULL,
  emergency_contact_name = NULL, emergency_contact_phone = NULL;
DELETE FROM participant_memory_passenger;
