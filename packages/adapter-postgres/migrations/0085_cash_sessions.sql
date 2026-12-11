-- Cash sessions reference the existing ledger, never a parallel balance.
CREATE TABLE cash_session (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 actor text NOT NULL,
 label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
 opened_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 cash_cents bigint,
 card_cents bigint,
 counted_cash_cents bigint,
 difference_cents bigint,
 UNIQUE (organization_id, event_id, id),
 FOREIGN KEY (organization_id, event_id) REFERENCES event(organization_id, id) ON DELETE CASCADE,
 CHECK ((closed_at IS NULL AND cash_cents IS NULL AND card_cents IS NULL AND counted_cash_cents IS NULL AND difference_cents IS NULL)
 OR (closed_at IS NOT NULL AND cash_cents IS NOT NULL AND card_cents IS NOT NULL AND counted_cash_cents IS NOT NULL AND difference_cents IS NOT NULL AND counted_cash_cents >= 0 AND difference_cents = counted_cash_cents - cash_cents))
);
CREATE UNIQUE INDEX cash_session_one_open ON cash_session(organization_id, event_id, actor) WHERE closed_at IS NULL;
CREATE TABLE cash_session_payment (
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 session_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 PRIMARY KEY (organization_id, payment_id),
 FOREIGN KEY (organization_id, event_id, session_id) REFERENCES cash_session(organization_id, event_id, id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id, payment_id) REFERENCES invoice_payment(organization_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE FUNCTION guard_cash_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'UPDATE' THEN
   IF current_setting('app.event_maintenance',true) = 'on'
      AND NEW.actor = 'retention:' || OLD.id::text AND NEW.label = '[erased]'
      AND (to_jsonb(NEW) - 'actor' - 'label') = (to_jsonb(OLD) - 'actor' - 'label') THEN
     RETURN NEW;
   END IF;
   IF OLD.closed_at IS NOT NULL OR (NEW.id, NEW.organization_id, NEW.event_id, NEW.actor, NEW.label, NEW.opened_at)
      IS DISTINCT FROM (OLD.id, OLD.organization_id, OLD.event_id, OLD.actor, OLD.label, OLD.opened_at) OR NEW.closed_at IS NULL THEN
     RAISE EXCEPTION 'cash session is immutable';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cash_session_immutable BEFORE UPDATE ON cash_session FOR EACH ROW EXECUTE FUNCTION guard_cash_session();
SELECT install_archive_guard('cash_session');
SELECT install_archive_guard('cash_session_payment');
--> statement-breakpoint
CREATE FUNCTION guard_cash_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s cash_session; p invoice_payment; invoice_event uuid;
BEGIN
 IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'cash booking links are immutable'; END IF;
 IF TG_OP = 'DELETE' THEN
   IF EXISTS (SELECT 1 FROM event WHERE organization_id = OLD.organization_id AND id = OLD.event_id) THEN
     RAISE EXCEPTION 'cash booking links are immutable';
   END IF;
   RETURN OLD;
 END IF;
 SELECT * INTO s FROM cash_session WHERE organization_id = NEW.organization_id AND id = NEW.session_id FOR UPDATE;
 SELECT * INTO p FROM invoice_payment WHERE organization_id = NEW.organization_id AND id = NEW.payment_id;
 SELECT event_id INTO invoice_event FROM invoice WHERE organization_id = p.organization_id AND id = p.invoice_id;
 IF s.closed_at IS NOT NULL OR p.method NOT IN ('cash','card') OR p.amount_cents <= 0
    OR p.actor IS DISTINCT FROM s.actor OR invoice_event IS DISTINCT FROM s.event_id THEN
   RAISE EXCEPTION 'invalid cash booking';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cash_links_immutable BEFORE INSERT OR UPDATE OR DELETE ON cash_session_payment FOR EACH ROW EXECUTE FUNCTION guard_cash_links();
CREATE FUNCTION guard_cash_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM event WHERE organization_id = OLD.organization_id AND id = OLD.event_id) THEN
   RAISE EXCEPTION 'cash session is immutable';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER cash_session_no_delete BEFORE DELETE ON cash_session FOR EACH ROW EXECUTE FUNCTION guard_cash_delete();
