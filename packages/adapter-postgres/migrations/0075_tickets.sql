CREATE TABLE ticket (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  event_id uuid NOT NULL,
  registration_group_id uuid,
  entry_id uuid,
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 200),
  participant_email text NOT NULL CHECK (length(participant_email) BETWEEN 3 AND 320),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','waiting_participant','resolved')),
  assignee_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,event_id,id),
  FOREIGN KEY (organization_id,event_id) REFERENCES event(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,event_id,registration_group_id) REFERENCES registration_group(organization_id,event_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,entry_id) REFERENCES entry(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,assignee_id) REFERENCES organization_membership(organization_id,user_identity_id),
  CHECK (entry_id IS NULL OR registration_group_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX ticket_inbox_idx ON ticket(organization_id,event_id,status,updated_at DESC);
CREATE INDEX ticket_group_idx ON ticket(organization_id,registration_group_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE ticket_message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  event_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 20000),
  author text NOT NULL CHECK (author IN ('participant','office','system')),
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (NOT internal OR author <> 'participant'),
  FOREIGN KEY (organization_id,event_id,ticket_id) REFERENCES ticket(organization_id,event_id,id) ON DELETE CASCADE
);
CREATE INDEX ticket_message_thread_idx ON ticket_message(organization_id,ticket_id,created_at,id);
--> statement-breakpoint
CREATE TABLE ticket_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  event_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created','replied','updated')),
  actor text NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}',
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (organization_id,event_id,ticket_id) REFERENCES ticket(organization_id,event_id,id) ON DELETE CASCADE
);
CREATE INDEX ticket_audit_thread_idx ON ticket_audit(organization_id,ticket_id,occurred_at,id);
--> statement-breakpoint
-- Read receipts are bookkeeping, not operational event edits: archives stay readable.
CREATE TABLE ticket_read (
  organization_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  audience text NOT NULL CHECK (audience IN ('office','participant')),
  read_at timestamptz NOT NULL,
  PRIMARY KEY (organization_id,ticket_id,audience),
  FOREIGN KEY (organization_id,ticket_id) REFERENCES ticket(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE FUNCTION validate_ticket_entry_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM entry WHERE organization_id=NEW.organization_id AND id=NEW.entry_id
      AND event_id=NEW.event_id AND registration_group_id=NEW.registration_group_id
  ) THEN RAISE EXCEPTION 'Ticket entry scope mismatch' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ticket_entry_scope BEFORE INSERT OR UPDATE ON ticket FOR EACH ROW EXECUTE FUNCTION validate_ticket_entry_scope();
--> statement-breakpoint
SELECT install_archive_guard('ticket');
SELECT install_archive_guard('ticket_message');
SELECT install_archive_guard('ticket_audit');
CREATE TRIGGER retention_read_only BEFORE INSERT OR UPDATE ON ticket FOR EACH ROW EXECUTE FUNCTION guard_erased_event_participants();
CREATE TRIGGER retention_read_only BEFORE INSERT OR UPDATE ON ticket_message FOR EACH ROW EXECUTE FUNCTION guard_erased_event_participants();
CREATE TRIGGER retention_read_only BEFORE INSERT OR UPDATE ON ticket_audit FOR EACH ROW EXECUTE FUNCTION guard_erased_event_participants();
