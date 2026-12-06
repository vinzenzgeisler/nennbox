CREATE TABLE organization_legal_text (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigserial NOT NULL,
  organization_id uuid NOT NULL REFERENCES organization(id),
  kind text NOT NULL CHECK (kind IN ('privacy','terms','imprint','health','media','memory','waiver')),
  template_version text NOT NULL,
  text text NOT NULL CHECK (length(trim(text)) > 0 AND position('{{' in text) = 0),
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX organization_legal_text_latest_idx ON organization_legal_text(organization_id, kind, sequence);
--> statement-breakpoint
CREATE FUNCTION reject_legal_text_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Adopted legal text versions are immutable';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organization_legal_text_immutable BEFORE UPDATE OR DELETE ON organization_legal_text
FOR EACH ROW EXECUTE FUNCTION reject_legal_text_mutation();

--> statement-breakpoint
ALTER TABLE consent_evidence ADD COLUMN text_snapshot text, ADD COLUMN required_snapshot jsonb;

--> statement-breakpoint
ALTER TABLE participant_memory_consent ADD COLUMN wording_text jsonb;

--> statement-breakpoint
ALTER TABLE entry_passenger_consent_evidence ADD COLUMN text_snapshot text, ADD COLUMN required_snapshot boolean;
