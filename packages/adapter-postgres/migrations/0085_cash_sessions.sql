-- Cash sessions reference the existing ledger, never a parallel balance.
CREATE TABLE cash_session (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 actor text NOT NULL,
 label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
 opening_cash_cents integer NOT NULL DEFAULT 0 CHECK (opening_cash_cents >= 0),
 opened_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 closed_reversal_ids uuid[] NOT NULL DEFAULT '{}',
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
CREATE INDEX cash_session_actor_history ON cash_session(organization_id,event_id,actor,opened_at DESC);
CREATE TABLE cash_session_payment (
 organization_id uuid NOT NULL,
 event_id uuid NOT NULL,
 session_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 PRIMARY KEY (organization_id, payment_id),
 FOREIGN KEY (organization_id, event_id, session_id) REFERENCES cash_session(organization_id, event_id, id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id, payment_id) REFERENCES invoice_payment(organization_id, id) ON DELETE CASCADE
);
CREATE INDEX cash_session_payment_session ON cash_session_payment(organization_id,session_id);
--> statement-breakpoint
CREATE FUNCTION guard_cash_session() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_cash bigint; expected_card bigint;
BEGIN
 IF TG_OP = 'INSERT' THEN
   IF NEW.closed_at IS NOT NULL OR cardinality(NEW.closed_reversal_ids) <> 0 THEN RAISE EXCEPTION 'cash session must be opened first'; END IF;
   RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' THEN
   IF current_setting('app.event_maintenance',true) = 'on'
      AND NEW.actor = 'retention:' || OLD.id::text AND NEW.label = '[erased]'
      AND (to_jsonb(NEW) - 'actor' - 'label') = (to_jsonb(OLD) - 'actor' - 'label') THEN
     RETURN NEW;
   END IF;
   IF OLD.closed_at IS NOT NULL OR (NEW.id, NEW.organization_id, NEW.event_id, NEW.actor, NEW.label, NEW.opened_at, NEW.opening_cash_cents)
      IS DISTINCT FROM (OLD.id, OLD.organization_id, OLD.event_id, OLD.actor, OLD.label, OLD.opened_at, OLD.opening_cash_cents) OR NEW.closed_at IS NULL THEN
     RAISE EXCEPTION 'cash session is immutable';
   END IF;
 END IF;
 IF NEW.closed_at IS NOT NULL THEN
   PERFORM i.id FROM invoice i WHERE i.organization_id = NEW.organization_id
     AND i.id IN (SELECT p.invoice_id FROM cash_session_payment cp JOIN invoice_payment p
       ON p.organization_id=cp.organization_id AND p.id=cp.payment_id
       WHERE cp.organization_id=NEW.organization_id AND cp.session_id=NEW.id)
     ORDER BY i.id FOR UPDATE;
   -- Capture membership, not transaction timestamps: late/backdated corrections cannot
   -- mutate a closed report. Invoice locks fence this snapshot against correct().
   SELECT coalesce(array_agg(r.id), '{}'::uuid[]) INTO NEW.closed_reversal_ids
   FROM cash_session_payment cp JOIN invoice_payment p ON p.organization_id=cp.organization_id AND p.id=cp.payment_id
   JOIN invoice_payment r ON r.organization_id=p.organization_id AND r.reverses_payment_id=p.id
   WHERE cp.organization_id=NEW.organization_id AND cp.session_id=NEW.id;
   SELECT NEW.opening_cash_cents + coalesce(sum(p.amount_cents + coalesce(r.amount_cents,0)) FILTER (WHERE p.method='cash'),0),
     coalesce(sum(p.amount_cents + coalesce(r.amount_cents,0)) FILTER (WHERE p.method='card'),0)
   INTO expected_cash, expected_card
   FROM cash_session_payment cp JOIN invoice_payment p ON p.organization_id=cp.organization_id AND p.id=cp.payment_id
   LEFT JOIN invoice_payment r ON r.organization_id=p.organization_id AND r.reverses_payment_id=p.id AND r.id = ANY(NEW.closed_reversal_ids)
   WHERE cp.organization_id=NEW.organization_id AND cp.session_id=NEW.id;
   IF NEW.cash_cents IS DISTINCT FROM expected_cash OR NEW.card_cents IS DISTINCT FROM expected_card THEN
     RAISE EXCEPTION 'cash snapshot does not match ledger';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cash_session_immutable BEFORE INSERT OR UPDATE ON cash_session FOR EACH ROW EXECUTE FUNCTION guard_cash_session();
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
