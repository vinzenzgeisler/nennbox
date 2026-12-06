-- Zahlungsbereich (#285): Fälligkeit, Erinnerungen, Buchungsarten, Auditspur.

-- Ledger methods: 'manual' stays for rows booked before this migration (a
-- manually recorded bank transfer); new bookings name transfer, cash or card.
ALTER TABLE invoice_payment DROP CONSTRAINT invoice_payment_method_check;
ALTER TABLE invoice_payment ADD CONSTRAINT invoice_payment_method_check
  CHECK (method IN ('manual','online','transfer','cash','card'));

--> statement-breakpoint
ALTER TABLE invoice
  ADD COLUMN due_at timestamptz,
  ADD COLUMN admitted_at timestamptz,
  ADD COLUMN cancelled_reason text,
  ADD COLUMN cancelled_by text;

--> statement-breakpoint
ALTER TABLE payment_refund_intent
  ADD COLUMN percent_override integer,
  ADD COLUMN override_reason text,
  ADD COLUMN override_by text,
  ADD CONSTRAINT payment_refund_intent_override_check
    CHECK (percent_override IS NULL OR (percent_override BETWEEN 0 AND 100 AND length(trim(coalesce(override_reason, ''))) > 0));

--> statement-breakpoint
CREATE TABLE event_payment_settings (
  organization_id uuid NOT NULL,
  event_id uuid NOT NULL,
  invoice_basis text NOT NULL DEFAULT 'admission',
  due_days integer NOT NULL DEFAULT 14,
  due_cap text NOT NULL DEFAULT 'registration_close',
  reminders_automatic boolean NOT NULL DEFAULT false,
  reminder_levels integer NOT NULL DEFAULT 2,
  reminder_first_days integer NOT NULL DEFAULT 5,
  reminder_second_days integer NOT NULL DEFAULT 10,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, event_id),
  CONSTRAINT event_payment_settings_event_fk FOREIGN KEY (organization_id, event_id)
    REFERENCES event(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT event_payment_settings_basis_check CHECK (invoice_basis IN ('registration','admission')),
  CONSTRAINT event_payment_settings_due_days_check CHECK (due_days BETWEEN 0 AND 365),
  CONSTRAINT event_payment_settings_cap_check CHECK (due_cap IN ('none','registration_close','event_start')),
  CONSTRAINT event_payment_settings_levels_check CHECK (reminder_levels IN (1,2)),
  CONSTRAINT event_payment_settings_reminder_days_check CHECK (
    reminder_first_days BETWEEN 0 AND 180 AND reminder_second_days BETWEEN 0 AND 365
    AND reminder_second_days > reminder_first_days)
);

--> statement-breakpoint
CREATE TABLE invoice_reminder (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  level integer NOT NULL,
  mode text NOT NULL,
  actor text NOT NULL,
  outbox_id uuid REFERENCES email_outbox(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoice_reminder_invoice_fk FOREIGN KEY (organization_id, invoice_id)
    REFERENCES invoice(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT invoice_reminder_level_check CHECK (level IN (1,2)),
  CONSTRAINT invoice_reminder_mode_check CHECK (mode IN ('manual','automatic')),
  CONSTRAINT invoice_reminder_actor_check CHECK (length(trim(actor)) > 0)
);
-- An automatic reminder exists once per invoice and level, whatever the worker retries.
CREATE UNIQUE INDEX invoice_reminder_automatic_unique ON invoice_reminder (organization_id, invoice_id, level) WHERE mode = 'automatic';
CREATE INDEX invoice_reminder_invoice_idx ON invoice_reminder (organization_id, invoice_id, created_at);

--> statement-breakpoint
-- Changes of payment methods, bank account and due/reminder rules. Counts only, no personal data.
CREATE TABLE event_payment_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  event_id uuid,
  action text NOT NULL,
  actor text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_payment_audit_action_check CHECK (length(trim(action)) > 0)
);
CREATE INDEX event_payment_audit_event_idx ON event_payment_audit (organization_id, event_id, created_at);

--> statement-breakpoint
-- Due date of one invoice from the event rule. NULL while the basis has not happened
-- (admission basis, not yet admitted). A cap that lies before the basis is ignored.
CREATE FUNCTION invoice_due_at(p_org uuid, p_event uuid, p_created timestamptz, p_admitted timestamptz)
RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
DECLARE
  s event_payment_settings%ROWTYPE;
  basis timestamptz;
  due timestamptz;
  cap timestamptz;
  closes timestamptz;
  starts date;
BEGIN
  SELECT * INTO s FROM event_payment_settings WHERE organization_id = p_org AND event_id = p_event;
  IF NOT FOUND THEN
    s.invoice_basis := 'admission'; s.due_days := 14; s.due_cap := 'registration_close';
  END IF;
  basis := CASE WHEN s.invoice_basis = 'registration' THEN p_created ELSE p_admitted END;
  IF basis IS NULL THEN RETURN NULL; END IF;
  due := basis + make_interval(days => s.due_days);
  SELECT registration_closes_at, starts_on INTO closes, starts FROM event WHERE organization_id = p_org AND id = p_event;
  cap := CASE s.due_cap
    WHEN 'registration_close' THEN closes
    WHEN 'event_start' THEN (starts::timestamp AT TIME ZONE 'UTC')
    ELSE NULL END;
  IF cap IS NOT NULL AND cap >= basis AND cap < due THEN due := cap; END IF;
  RETURN due;
END $$;

--> statement-breakpoint
CREATE FUNCTION invoice_set_due_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.due_at := invoice_due_at(NEW.organization_id, NEW.event_id, NEW.created_at, NEW.admitted_at);
  RETURN NEW;
END $$;
CREATE TRIGGER invoice_10_due_at BEFORE INSERT OR UPDATE OF admitted_at ON invoice
FOR EACH ROW EXECUTE FUNCTION invoice_set_due_at();

--> statement-breakpoint
-- Admission starts the clock of an admission-based due date.
CREATE FUNCTION entry_mark_invoice_admitted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.acceptance_status = 'accepted' AND (TG_OP = 'INSERT' OR OLD.acceptance_status IS DISTINCT FROM 'accepted') THEN
    UPDATE invoice SET admitted_at = now()
    WHERE organization_id = NEW.organization_id AND registration_group_id = NEW.registration_group_id
      AND admitted_at IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entry_mark_invoice_admitted AFTER INSERT OR UPDATE OF acceptance_status ON entry
FOR EACH ROW EXECUTE FUNCTION entry_mark_invoice_admitted();

--> statement-breakpoint
-- A changed rule moves the due date of invoices that are still unpaid and have not been
-- reminded; a reminder already sent keeps the date it was based on.
CREATE FUNCTION refresh_event_invoice_due(p_org uuid, p_event uuid) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE changed integer;
BEGIN
  UPDATE invoice i SET due_at = invoice_due_at(i.organization_id, i.event_id, i.created_at, i.admitted_at)
  WHERE i.organization_id = p_org AND i.event_id = p_event
    AND i.status IN ('open','partially_paid')
    AND NOT EXISTS (SELECT 1 FROM invoice_reminder r WHERE r.organization_id = i.organization_id AND r.invoice_id = i.id)
    AND i.due_at IS DISTINCT FROM invoice_due_at(i.organization_id, i.event_id, i.created_at, i.admitted_at);
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;

--> statement-breakpoint
CREATE FUNCTION event_refresh_invoice_due() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.registration_closes_at IS DISTINCT FROM OLD.registration_closes_at OR NEW.starts_on IS DISTINCT FROM OLD.starts_on THEN
    PERFORM refresh_event_invoice_due(NEW.organization_id, NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER event_refresh_invoice_due AFTER UPDATE OF registration_closes_at, starts_on ON event
FOR EACH ROW EXECUTE FUNCTION event_refresh_invoice_due();

--> statement-breakpoint
-- Backfill rule (documented in docs/architecture/payments-area.md): the admission time is the
-- first recorded acceptance of an entry of the group; a group that is accepted without such a
-- record counts as admitted at invoice creation; any other group stays without a due date.
-- The due date then follows the default rule (14 days after admission, capped at registration close).
-- Archived events are backfilled as well; the archive guard allows the maintenance flag only inside this transaction.
SELECT set_config('app.event_maintenance', 'on', true);

--> statement-breakpoint
UPDATE invoice i SET admitted_at = coalesce(
  (SELECT min(a.occurred_at) FROM entry_audit_event a JOIN entry e ON e.organization_id = a.organization_id AND e.id = a.entry_id
    WHERE e.organization_id = i.organization_id AND e.registration_group_id = i.registration_group_id
      AND a.transition = 'acceptance' AND (a.to_status = 'accepted' OR a.status_category = 'accepted')),
  CASE WHEN EXISTS (SELECT 1 FROM entry e WHERE e.organization_id = i.organization_id
      AND e.registration_group_id = i.registration_group_id AND e.acceptance_status = 'accepted')
    THEN i.created_at END);

--> statement-breakpoint
UPDATE invoice SET due_at = invoice_due_at(organization_id, event_id, created_at, admitted_at)
WHERE status <> 'cancelled';

--> statement-breakpoint
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_template_key_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_template_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed'));

--> statement-breakpoint
ALTER TABLE email_template_version DROP CONSTRAINT email_template_version_key_check;
ALTER TABLE email_template_version ADD CONSTRAINT email_template_version_key_check CHECK (template_key IN ('verification','registration-resume','entry-received','accepted','rejected','status-change','message-campaign','passenger-link','driver-portal-link','payment-received','team-invitation','participant-memory-link','participant-memory-delete','refund','document-rejected','waitlist-promoted','change-request-decided','ticket-message','payment-reminder-1','payment-reminder-2','payment-methods-changed'));

--> statement-breakpoint
-- Journal and list queries by event/time.
CREATE INDEX invoice_payment_org_time_idx ON invoice_payment (organization_id, occurred_at);
CREATE INDEX invoice_due_idx ON invoice (organization_id, event_id, due_at) WHERE status IN ('open','partially_paid');
