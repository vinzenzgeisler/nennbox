ALTER TABLE entry ALTER CONSTRAINT entry_org_group_fk DEFERRABLE INITIALLY IMMEDIATE;

--> statement-breakpoint
-- Ordinary event data is immutable in archives. Only the transaction-scoped,
-- server-owned system paths (retention/erasure/delete/person deletion, which set
-- app.event_maintenance themselves) can bypass this database guard.
--
-- Bulk-friendly: the guard is a statement-level AFTER trigger with transition
-- tables. It resolves the DISTINCT set of owning events of all touched rows with
-- set-based joins and takes ONE ordered FOR SHARE per event, instead of a per-row
-- lookup. Event locks are taken in (organization_id, id) order. Writers should
-- already hold the event share lock (event-write-guard.ts): lock order is always
-- event first, then entry/group/invoice rows.
CREATE FUNCTION guard_archived_event_data() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cols text[]; sel text; src text; archived boolean;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN RETURN NULL; END IF;
  -- Only the reference columns the table really has are read (typed DISTINCT,
  -- no per-row jsonb conversion): bulk statements stay cheap.
  SELECT array_agg(attname::text) INTO cols FROM pg_attribute
    WHERE attrelid = TG_RELID AND attnum > 0 AND NOT attisdropped;
  SELECT string_agg(CASE WHEN c = ANY(cols) THEN format('t.%I', c) ELSE 'NULL::uuid' END || ' AS ' || a, ', ')
    INTO sel FROM (VALUES ('organization_id','org'),('event_id','ev'),('entry_id','entry_id'),
      ('registration_group_id','grp'),('invoice_id','inv'),('payment_id','pay'),
      ('reverses_payment_id','rpay'),('campaign_id','camp'),('passenger_id','pax')) AS m(c, a);
  src := CASE TG_OP
    WHEN 'INSERT' THEN format('SELECT DISTINCT %s FROM new_rows t', sel)
    WHEN 'DELETE' THEN format('SELECT DISTINCT %s FROM old_rows t', sel)
    ELSE format('SELECT %s FROM old_rows t UNION SELECT %s FROM new_rows t', sel, sel) END;
  -- Every reference is checked independently (reparenting cannot hide the
  -- archived OLD owner; a mismatched direct event_id cannot hide an archived
  -- payment/campaign owner).
  EXECUTE format($q$
    WITH refs AS (%s),
    owners AS (
      SELECT org, ev AS id FROM refs WHERE ev IS NOT NULL
      UNION SELECT e.organization_id, e.event_id FROM entry e
        JOIN (SELECT DISTINCT org, entry_id FROM refs WHERE entry_id IS NOT NULL) r
          ON e.organization_id=r.org AND e.id=r.entry_id
      UNION SELECT g.organization_id, g.event_id FROM registration_group g
        JOIN (SELECT DISTINCT org, grp FROM refs WHERE grp IS NOT NULL) r
          ON g.organization_id=r.org AND g.id=r.grp
      UNION SELECT i.organization_id, i.event_id FROM invoice i
        JOIN (SELECT DISTINCT org, inv FROM refs WHERE inv IS NOT NULL) r
          ON i.organization_id=r.org AND i.id=r.inv
      UNION SELECT i.organization_id, i.event_id FROM invoice_payment p
        JOIN invoice i ON i.organization_id=p.organization_id AND i.id=p.invoice_id
        JOIN (SELECT DISTINCT org, pay AS pid FROM refs WHERE pay IS NOT NULL
              UNION SELECT DISTINCT org, rpay FROM refs WHERE rpay IS NOT NULL) r
          ON p.organization_id=r.org AND p.id=r.pid
      UNION SELECT c.organization_id, c.event_id FROM message_campaign c
        JOIN (SELECT DISTINCT org, camp FROM refs WHERE camp IS NOT NULL) r
          ON c.organization_id=r.org AND c.id=r.camp
      UNION SELECT x.organization_id, x.event_id FROM entry_passenger x
        JOIN (SELECT DISTINCT org, pax FROM refs WHERE pax IS NOT NULL) r
          ON x.organization_id=r.org AND x.id=r.pax)
    SELECT coalesce(bool_or(s.status = 'archived'), false) FROM (
      SELECT ev.status FROM event ev
      WHERE (ev.organization_id, ev.id) IN (SELECT org, id FROM owners)
      ORDER BY ev.organization_id, ev.id FOR SHARE) s$q$, src) INTO archived;
  IF archived THEN RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000'; END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- The event row itself: one row per statement in practice, so a row trigger is fine.
CREATE FUNCTION guard_archived_event_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.status = 'archived' THEN
    RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
-- Installs the guard on an event-owned table. New event-owned tables must call
-- this (the inventory test fails otherwise) unless they are documented bookkeeping.
CREATE FUNCTION install_archive_guard(tab text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF tab = 'event' THEN
    EXECUTE 'CREATE TRIGGER archive_read_only BEFORE INSERT OR UPDATE OR DELETE ON event FOR EACH ROW EXECUTE FUNCTION guard_archived_event_row()';
    RETURN;
  END IF;
  EXECUTE format('CREATE TRIGGER archive_read_only_ins AFTER INSERT ON %I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data()', tab);
  EXECUTE format('CREATE TRIGGER archive_read_only_upd AFTER UPDATE ON %I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data()', tab);
  EXECUTE format('CREATE TRIGGER archive_read_only_del AFTER DELETE ON %I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_archived_event_data()', tab);
END $$;
--> statement-breakpoint
-- Accounting (invoice_payment, payments audit, provider/refund bookkeeping) is
-- deliberately NOT guarded: received money must be bookable on archived events.
-- Only the payment-derived invoice columns (status, paid_at) may change on an
-- archived invoice.
CREATE FUNCTION guard_archived_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state text;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'status' - 'paid_at') = (to_jsonb(OLD) - 'status' - 'paid_at') THEN
    RETURN NEW;
  END IF;
  SELECT status INTO state FROM event
    WHERE organization_id = coalesce(OLD.organization_id, NEW.organization_id)
      AND id IN (OLD.event_id, NEW.event_id) AND status = 'archived' FOR SHARE;
  IF FOUND THEN RAISE EXCEPTION 'Archived event is read-only' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['event','event_class','event_class_pricing_rule','registration_group','entry',
    'entry_passenger','entry_change_request','entry_document','event_entry_document_type',
    'event_consent_terms_audit','entry_note','entry_amount_adjustment','entry_status_category',
    'timing_measurement','timing_result_version'] LOOP
    IF to_regclass(tab) IS NOT NULL THEN PERFORM install_archive_guard(tab); END IF;
  END LOOP;
  CREATE TRIGGER archive_read_only BEFORE INSERT OR UPDATE OR DELETE ON invoice
    FOR EACH ROW EXECUTE FUNCTION guard_archived_invoice();
END $$;

--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['entry_status_dimension_value','event_entry_status_dimension_config',
    'entry_status_dimension_audit','event_entry_status_dimension_config_audit','entry_status_hints_audit',
    'event_print_settings','event_module','workbasket_configuration'] LOOP
    IF to_regclass(tab) IS NOT NULL THEN PERFORM install_archive_guard(tab); END IF;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION guard_erased_event_participants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE data jsonb; eid uuid; health_erased boolean; personal_erased boolean;
BEGIN
  IF current_setting('app.event_maintenance',true) = 'on' THEN RETURN NEW; END IF;
  data := to_jsonb(NEW);
  eid := (data->>'event_id')::uuid;
  IF eid IS NULL AND data ? 'entry_id' THEN
    SELECT event_id INTO eid FROM entry WHERE organization_id = NEW.organization_id AND id = (data->>'entry_id')::uuid;
  END IF;
  -- Serialize the check with the worker's event claim before observing its phase marker.
  PERFORM id FROM event WHERE organization_id = NEW.organization_id AND id = eid FOR SHARE;
  SELECT health_erased_at IS NOT NULL, erased_at IS NOT NULL INTO health_erased, personal_erased
    FROM event_retention_state WHERE organization_id = NEW.organization_id AND event_id = eid;
  IF personal_erased THEN RAISE EXCEPTION 'Participant retention has elapsed' USING ERRCODE = '55000'; END IF;
  IF health_erased AND TG_TABLE_NAME = 'registration_form_draft' THEN
    RAISE EXCEPTION 'Health retention has elapsed' USING ERRCODE = '55000';
  END IF;
  IF health_erased AND (
    data->>'blood_group' IS NOT NULL OR data->>'emergency_contact_name' IS NOT NULL OR data->>'emergency_contact_phone' IS NOT NULL
    OR (data->>'field_key' IN ('bloodGroup','emergencyContact') AND
      (coalesce(data->'new_value','null'::jsonb) <> 'null'::jsonb OR coalesce(data->'old_value','null'::jsonb) <> 'null'::jsonb))
  ) THEN RAISE EXCEPTION 'Health retention has elapsed' USING ERRCODE = '55000'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['registration_group','entry_passenger','entry_change_request','entry_document','registration_form_upload','registration_form_draft'] LOOP
    EXECUTE format('CREATE TRIGGER retention_read_only BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION guard_erased_event_participants()', tab);
  END LOOP;
END $$;

--> statement-breakpoint
-- A claimed artifact job reserves its output object id before any bytes are
-- generated or uploaded, so crashed or erased jobs leave a durable cleanup intent.
ALTER TABLE artifact_job DROP CONSTRAINT artifact_job_object_metadata_check;
--> statement-breakpoint
ALTER TABLE artifact_job ADD CONSTRAINT artifact_job_object_metadata_check CHECK (
  (status = 'ready' AND object_id IS NOT NULL AND sha256 IS NOT NULL AND content_type IS NOT NULL)
  OR (status = 'processing' AND sha256 IS NULL AND content_type IS NULL)
  OR (status NOT IN ('ready','processing') AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL)
  OR (status = 'ready' AND object_id IS NULL AND sha256 IS NULL AND content_type IS NULL
    AND coalesce(expires_at, created_at + interval '24 hours') <= now())
);
