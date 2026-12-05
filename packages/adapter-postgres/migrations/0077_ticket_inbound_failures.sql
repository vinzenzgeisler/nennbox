-- Failed (isolated) and discarded receipts. 0076 is unreleased; this amends it as a new, contiguous step.
ALTER TABLE ticket_inbound_mail DROP CONSTRAINT ticket_inbound_mail_status_check;
ALTER TABLE ticket_inbound_mail ADD CONSTRAINT ticket_inbound_mail_status_check CHECK (status IN ('processing','published','parked','failed','discarded'));
ALTER TABLE ticket_inbound_mail ADD CONSTRAINT ticket_inbound_mail_bounds_check CHECK (
  (reason IS NULL OR length(reason) <= 40) AND (sender IS NULL OR length(sender) <= 254) AND (subject IS NULL OR length(subject) <= 200)
);
