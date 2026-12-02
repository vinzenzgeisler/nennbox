-- Deferred until an actual promotion; a withdrawal/rejection while waiting
-- must not create a fee that was never due.
ALTER TABLE entry ADD COLUMN start_fee_deferred boolean NOT NULL DEFAULT false;
UPDATE entry SET start_fee_deferred = true
WHERE entry_status_category(organization_id, workflow_revision_id, acceptance_status, false) = 'waitlisted';
--> statement-breakpoint
CREATE FUNCTION entry_start_fee_deferral() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE category text;
BEGIN
 category := entry_status_category(NEW.organization_id, NEW.workflow_revision_id, NEW.acceptance_status, false);
 IF category IS NULL THEN RETURN NEW; END IF;
 IF category = 'waitlisted' THEN NEW.start_fee_deferred := true;
 ELSIF category IN ('withdrawn', 'rejected') THEN
   NEW.start_fee_deferred := CASE WHEN TG_OP = 'UPDATE' THEN OLD.start_fee_deferred ELSE false END;
 ELSE NEW.start_fee_deferred := false;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER entry_start_fee_deferral BEFORE INSERT OR UPDATE OF acceptance_status, workflow_revision_id ON entry
FOR EACH ROW EXECUTE FUNCTION entry_start_fee_deferral();
--> statement-breakpoint
-- A snapshot is shared by the registration group. Charge only participating
-- quantities, using its original class tariff, not today's pricing settings.
CREATE FUNCTION registration_collectible_total(org uuid, grp uuid, snapshot jsonb)
RETURNS integer LANGUAGE sql STABLE AS $$
 WITH lines AS (
   SELECT l, greatest(0, (l->>'quantity')::int - (
     SELECT count(*)::int FROM entry e
     WHERE e.organization_id = org AND e.registration_group_id = grp
       AND e.class_id::text = l->>'classId'
       AND e.deleted_at IS NULL AND e.start_fee_deferred
   )) AS quantity
   FROM jsonb_array_elements(snapshot->'lines') l
 ), amounts AS (
   SELECT coalesce(sum((l->>'totalCents')::numeric), 0) AS original,
     coalesce(sum((l->>'quantity')::numeric), 0) AS original_quantity,
     coalesce(sum(quantity), 0) AS collectible_quantity,
     coalesce(sum(CASE WHEN quantity = 0 THEN 0 ELSE greatest(0,
       (l->>'baseCents')::numeric * quantity +
       (l->>'additionalEntryAdjustmentCents')::numeric * (quantity - 1) -
       (l->>'earlyBirdDiscountCents')::numeric * quantity) END), 0) AS collectible
   FROM lines
 )
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM entry e WHERE e.organization_id = org AND e.registration_group_id = grp
     AND e.deleted_at IS NULL AND e.start_fee_deferred
 ) THEN (snapshot->>'totalCents')::int
 WHEN original > 0 THEN least((snapshot->>'totalCents')::int, round((snapshot->>'totalCents')::numeric * collectible / original)::int)
 -- An office adjustment can give an originally free group a nonzero price.
 -- With no tariff weights, allocate that adjustment by participating quantity.
 WHEN original_quantity > 0 THEN round((snapshot->>'totalCents')::numeric * collectible_quantity / original_quantity)::int
 ELSE 0 END FROM amounts
$$;
--> statement-breakpoint
CREATE FUNCTION invoice_waitlist_initial_amount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE snapshot jsonb;
BEGIN
 SELECT price_snapshot INTO snapshot FROM entry
 WHERE organization_id = NEW.organization_id AND registration_group_id = NEW.registration_group_id
   AND deleted_at IS NULL AND price_snapshot IS NOT NULL ORDER BY id LIMIT 1;
 IF snapshot IS NOT NULL THEN
   NEW.total_cents := registration_collectible_total(NEW.organization_id, NEW.registration_group_id, snapshot);
   IF NEW.total_cents = 0 THEN NEW.status := 'paid'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invoice_00_waitlist_initial BEFORE INSERT ON invoice
FOR EACH ROW EXECUTE FUNCTION invoice_waitlist_initial_amount();
--> statement-breakpoint
CREATE FUNCTION entry_waitlist_invoice_amount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE amount integer;
DECLARE received integer;
BEGIN
 IF NEW.price_snapshot IS NULL THEN RETURN NEW; END IF;
 IF NEW.start_fee_deferred = OLD.start_fee_deferred
 THEN RETURN NEW; END IF;
 -- Serialize against receipts/checkouts before reading the ledger balance.
 PERFORM 1 FROM invoice WHERE organization_id = NEW.organization_id
   AND registration_group_id = NEW.registration_group_id FOR UPDATE;
 amount := registration_collectible_total(NEW.organization_id, NEW.registration_group_id, NEW.price_snapshot);
 SELECT coalesce(sum(p.amount_cents), 0)::int INTO received FROM invoice_payment p JOIN invoice i
 ON i.organization_id = p.organization_id AND i.id = p.invoice_id
 WHERE i.organization_id = NEW.organization_id AND i.registration_group_id = NEW.registration_group_id;
 UPDATE invoice SET total_cents = amount, status = CASE WHEN status = 'cancelled' THEN status
   WHEN received >= amount THEN 'paid' WHEN received > 0 THEN 'partially_paid' ELSE 'open' END
 WHERE organization_id = NEW.organization_id AND registration_group_id = NEW.registration_group_id;
 RETURN NEW;
END $$;
CREATE TRIGGER entry_waitlist_invoice_amount AFTER UPDATE OF acceptance_status, workflow_revision_id ON entry
FOR EACH ROW EXECUTE FUNCTION entry_waitlist_invoice_amount();
--> statement-breakpoint
-- Ledger rows are never changed: historic receipts remain real money received.
WITH amounts AS (
 SELECT i.id, registration_collectible_total(i.organization_id, i.registration_group_id,
   (SELECT e.price_snapshot FROM entry e WHERE e.organization_id = i.organization_id
     AND e.registration_group_id = i.registration_group_id AND e.deleted_at IS NULL AND e.price_snapshot IS NOT NULL ORDER BY e.id LIMIT 1)) AS total,
   (SELECT coalesce(sum(p.amount_cents), 0) FROM invoice_payment p WHERE p.organization_id = i.organization_id AND p.invoice_id = i.id) AS received
 FROM invoice i WHERE EXISTS (SELECT 1 FROM entry e WHERE e.organization_id = i.organization_id
   AND e.registration_group_id = i.registration_group_id AND e.price_snapshot IS NOT NULL
   AND e.deleted_at IS NULL AND e.start_fee_deferred)
)
UPDATE invoice i SET total_cents = a.total, status = CASE WHEN i.status = 'cancelled' THEN i.status
 WHEN a.received >= a.total THEN 'paid' WHEN a.received > 0 THEN 'partially_paid' ELSE 'open' END
FROM amounts a WHERE a.id = i.id;
