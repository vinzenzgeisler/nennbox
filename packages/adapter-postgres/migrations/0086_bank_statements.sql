-- Bank statement reconciliation (#287). Imported credit lines are workpapers of the
-- ledger: booking happens only through invoice_payment, never through a second balance.
CREATE TABLE bank_statement_import (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 format text NOT NULL CHECK (format IN ('camt053','csv')),
 actor text NOT NULL,
 line_count integer NOT NULL CHECK (line_count >= 0),
 duplicate_count integer NOT NULL CHECK (duplicate_count >= 0),
 skipped_count integer NOT NULL CHECK (skipped_count >= 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id, event_id, id),
 FOREIGN KEY (organization_id, event_id) REFERENCES event(organization_id, id) ON DELETE CASCADE
);
CREATE INDEX bank_statement_import_event ON bank_statement_import(organization_id, event_id, created_at DESC);
CREATE TABLE bank_statement_line (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 import_id uuid NOT NULL,
 line_hash text NOT NULL CHECK (line_hash ~ '^[0-9a-f]{64}$'),
 booking_date date NOT NULL,
 amount_cents integer NOT NULL CHECK (amount_cents > 0),
 currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 -- Personal data of the payer: kept like accounting documents, then erased.
 payer_name text,
 payer_iban text,
 remittance text NOT NULL DEFAULT '',
 bank_reference text,
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','booked','ignored')),
 payment_id uuid,
 resolved_by text,
 resolved_at timestamptz,
 ignore_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id, event_id, line_hash),
 UNIQUE (organization_id, event_id, id),
 FOREIGN KEY (organization_id, event_id, import_id) REFERENCES bank_statement_import(organization_id, event_id, id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id, payment_id) REFERENCES invoice_payment(organization_id, id) ON DELETE CASCADE,
 CHECK (
  (status = 'open' AND payment_id IS NULL AND resolved_at IS NULL AND resolved_by IS NULL AND ignore_reason IS NULL)
  OR (status = 'booked' AND payment_id IS NOT NULL AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL AND ignore_reason IS NULL)
  OR (status = 'ignored' AND payment_id IS NULL AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL AND ignore_reason IS NOT NULL)
 )
);
CREATE UNIQUE INDEX bank_statement_line_payment ON bank_statement_line(organization_id, payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX bank_statement_line_event_status ON bank_statement_line(organization_id, event_id, status, booking_date);
CREATE INDEX bank_statement_line_hash ON bank_statement_line(organization_id, line_hash);
--> statement-breakpoint
-- Only a full correction releases the receipt. An actual payout (refund_manual),
-- a marker alone, or a positive/partial/cross-invoice entry never does.
-- correct() inserts the counter-entry and its reversal audit atomically.
CREATE FUNCTION bank_payment_is_corrected(org uuid, payment uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
   SELECT 1 FROM invoice_payment p
   JOIN invoice_payment r ON r.organization_id = p.organization_id
     AND r.reverses_payment_id = p.id AND r.invoice_id = p.invoice_id
     AND r.amount_cents = -p.amount_cents AND r.method = p.method
   JOIN invoice_payment_audit_event a ON a.organization_id = r.organization_id
     AND a.payment_id = r.id AND a.action = 'reversal'
   WHERE p.organization_id = org AND p.id = payment
     AND p.amount_cents > 0 AND p.reverses_payment_id IS NULL
 )
$$;
--> statement-breakpoint
CREATE FUNCTION guard_bank_statement_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pay record;
BEGIN
 IF TG_OP = 'INSERT' THEN
   IF NEW.status <> 'open' THEN RAISE EXCEPTION 'bank statement line must be imported open'; END IF;
   RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN
   IF EXISTS (SELECT 1 FROM event WHERE organization_id = OLD.organization_id AND id = OLD.event_id) THEN
     RAISE EXCEPTION 'bank statement lines are immutable';
   END IF;
   RETURN OLD;
 END IF;
 -- Retention scrubs payer data; amounts, hash and booking link stay.
 IF current_setting('app.event_maintenance', true) = 'on'
    AND (to_jsonb(NEW) - 'payer_name' - 'payer_iban' - 'remittance' - 'bank_reference' - 'resolved_by' - 'ignore_reason')
      = (to_jsonb(OLD) - 'payer_name' - 'payer_iban' - 'remittance' - 'bank_reference' - 'resolved_by' - 'ignore_reason') THEN
   RETURN NEW;
 END IF;
 -- open -> booked | ignored, and ignored -> open. A booked line is final as long as its payment
 -- stands; once the payment was reversed (correction in the payments area) the line may be reopened.
 IF NOT ((OLD.status = 'open' AND NEW.status IN ('booked','ignored')) OR (OLD.status = 'ignored' AND NEW.status = 'open')
         OR (OLD.status = 'booked' AND NEW.status = 'open' AND bank_payment_is_corrected(OLD.organization_id, OLD.payment_id)))
    OR (to_jsonb(NEW) - 'status' - 'payment_id' - 'resolved_by' - 'resolved_at' - 'ignore_reason')
      <> (to_jsonb(OLD) - 'status' - 'payment_id' - 'resolved_by' - 'resolved_at' - 'ignore_reason') THEN
   RAISE EXCEPTION 'bank statement line is immutable';
 END IF;
 IF NEW.status = 'booked' THEN
   -- Only a transfer payment of exactly this amount on an invoice of the same event may be linked.
   SELECT p.amount_cents, p.method, i.event_id INTO pay
   FROM invoice_payment p JOIN invoice i ON i.organization_id = p.organization_id AND i.id = p.invoice_id
   WHERE p.organization_id = NEW.organization_id AND p.id = NEW.payment_id;
   IF NOT FOUND OR pay.amount_cents <> NEW.amount_cents OR pay.method <> 'transfer' OR pay.event_id <> NEW.event_id THEN
     RAISE EXCEPTION 'bank statement line does not match its payment';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bank_statement_line_guard BEFORE INSERT OR UPDATE OR DELETE ON bank_statement_line FOR EACH ROW EXECUTE FUNCTION guard_bank_statement_line();
--> statement-breakpoint
CREATE FUNCTION guard_bank_statement_import() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'UPDATE' THEN
   IF current_setting('app.event_maintenance', true) = 'on' AND (to_jsonb(NEW) - 'actor') = (to_jsonb(OLD) - 'actor') THEN
     RETURN NEW;
   END IF;
   RAISE EXCEPTION 'bank statement import is immutable';
 END IF;
 IF EXISTS (SELECT 1 FROM event WHERE organization_id = OLD.organization_id AND id = OLD.event_id)
    AND current_setting('app.event_maintenance', true) IS DISTINCT FROM 'on' THEN
   RAISE EXCEPTION 'bank statement import is immutable';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER bank_statement_import_guard BEFORE UPDATE OR DELETE ON bank_statement_import FOR EACH ROW EXECUTE FUNCTION guard_bank_statement_import();
