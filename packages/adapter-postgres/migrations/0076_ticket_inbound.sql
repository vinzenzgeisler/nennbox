CREATE TABLE ticket_inbound_mail (
  organization_id uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  message_id text NOT NULL CHECK (length(message_id) <= 256),
  status text NOT NULL CHECK (status IN ('processing','published','parked')),
  claim_token uuid NOT NULL,
  lease_until timestamptz NOT NULL,
  ticket_id uuid,
  reason text,
  sender text,
  subject text,
  body text CHECK (body IS NULL OR length(body) <= 20000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,message_id),
  FOREIGN KEY (organization_id,ticket_id) REFERENCES ticket(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX ticket_inbound_retention_idx ON ticket_inbound_mail(created_at);

--> statement-breakpoint
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_template_key_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_template_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message'));

--> statement-breakpoint
ALTER TABLE email_template_version DROP CONSTRAINT email_template_version_key_check;
ALTER TABLE email_template_version ADD CONSTRAINT email_template_version_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message'));
