-- Data-only migration generated with drizzle-kit --custom. Match complete known
-- version-1 defaults (0012 and the application default, including normalized
-- identity/meaning metadata), never just a label or category. Any customization,
-- including another status, color or transition, leaves the entire scope alone.
-- Append revisions, repin only live entries using the replaced current revision,
-- and journal their original pins. Historical/deleted/older-pinned entries and
-- historical revision/audit documents remain immutable.
DO $$
DECLARE
  source record;
  target_id uuid;
  target_workflow jsonb;
  accepted_index integer;
  next_version integer;
BEGIN
  LOCK TABLE entry_workflow_current, entry_workflow_revision, entry IN SHARE ROW EXCLUSIVE MODE;
  FOR source IN
    SELECT c.id AS current_id, r.*
    FROM entry_workflow_current c
    JOIN entry_workflow_revision r ON r.organization_id=c.organization_id AND r.id=c.workflow_revision_id
    WHERE r.workflow IN (
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false}]}'::jsonb,
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending","id":"pending","meaning":"new"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted","id":"accepted","meaning":"done"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected","id":"rejected","meaning":"rejected"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted","id":"waitlisted","meaning":"in_progress"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn","id":"withdrawn","meaning":"not_relevant"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false}]}'::jsonb,
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending","meaning":"new"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted","meaning":"in_progress"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted","meaning":"done"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected","meaning":"rejected"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn","meaning":"not_relevant"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"rejected","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"waitlisted","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"withdrawn","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true}]}'::jsonb,
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending","meaning":"new","id":"pending"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted","meaning":"in_progress","id":"waitlisted"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted","meaning":"done","id":"accepted"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected","meaning":"rejected","id":"rejected"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn","meaning":"not_relevant","id":"withdrawn"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"rejected","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"waitlisted","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true},{"from":"withdrawn","to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true}]}'::jsonb
,
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"accepted"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"rejected"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"waitlisted"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"withdrawn"}]}'::jsonb,
      '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending","id":"pending","meaning":"new"},{"key":"accepted","labels":{"de":"Angenommen","en":"Accepted"},"color":"#15803d","category":"accepted","id":"accepted","meaning":"done"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected","id":"rejected","meaning":"rejected"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted","id":"waitlisted","meaning":"in_progress"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn","id":"withdrawn","meaning":"not_relevant"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"accepted"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"rejected"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"waitlisted"},{"to":"pending","reasonRequired":true,"permission":"entry:write","notify":true,"reopen":true,"from":"withdrawn"}]}'::jsonb
    )
    ORDER BY r.organization_id, r.event_id NULLS FIRST
  LOOP
    SELECT (ordinality - 1)::integer INTO accepted_index
    FROM jsonb_array_elements(source.workflow->'statuses') WITH ORDINALITY AS s(status, ordinality)
    WHERE status->>'key'='accepted';
    target_workflow := jsonb_set(source.workflow, ARRAY['statuses', accepted_index::text, 'labels', 'de'], '"Zugelassen"'::jsonb);
    SELECT coalesce(max(version),0)+1 INTO next_version
    FROM entry_workflow_revision
    WHERE organization_id=source.organization_id AND event_id IS NOT DISTINCT FROM source.event_id;
    INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason)
    VALUES(source.organization_id,source.event_id,next_version,target_workflow,'migration:0066','Rename unchanged standard admission label')
    RETURNING id INTO target_id;
    UPDATE entry_workflow_current SET workflow_revision_id=target_id WHERE id=source.current_id;
    INSERT INTO entry_workflow_audit(organization_id,event_id,workflow_revision_id,actor,reason)
    VALUES(source.organization_id,source.event_id,target_id,'migration:0066','Rename unchanged standard admission label');
    INSERT INTO entry_audit_event(organization_id,entry_id,transition,from_status,to_status,actor,reason,workflow_revision_id)
    SELECT organization_id,id,'acceptance',acceptance_status,acceptance_status,'migration:0066',
      'Rename unchanged standard admission label',workflow_revision_id
    FROM entry WHERE organization_id=source.organization_id AND (event_id=source.event_id OR (source.event_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM entry_workflow_current ec
        WHERE ec.organization_id=entry.organization_id AND ec.event_id=entry.event_id)))
      AND workflow_revision_id=source.id AND deleted_at IS NULL;
    UPDATE entry SET workflow_revision_id=target_id, revision=revision+1
    WHERE organization_id=source.organization_id AND (event_id=source.event_id OR (source.event_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM entry_workflow_current ec
        WHERE ec.organization_id=entry.organization_id AND ec.event_id=entry.event_id)))
      AND workflow_revision_id=source.id AND deleted_at IS NULL;
  END LOOP;
END $$;
--> statement-breakpoint
-- Replace initialization, not migration 0012: new organizations and their newly
-- created events must receive the new label too. Keep all other defaults intact.
CREATE OR REPLACE FUNCTION create_organization_entry_workflow() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision_id uuid;
BEGIN
  INSERT INTO entry_workflow_revision(organization_id, event_id, version, workflow, actor, reason)
  VALUES (NEW.id, NULL, 1,
    '{"version":1,"statuses":[{"key":"pending","labels":{"de":"Ausstehend","en":"Pending"},"color":"#64748b","category":"pending"},{"key":"accepted","labels":{"de":"Zugelassen","en":"Accepted"},"color":"#15803d","category":"accepted"},{"key":"rejected","labels":{"de":"Abgelehnt","en":"Rejected"},"color":"#b91c1c","category":"rejected"},{"key":"waitlisted","labels":{"de":"Warteliste","en":"Waitlisted"},"color":"#a16207","category":"waitlisted"},{"key":"withdrawn","labels":{"de":"Zurückgezogen","en":"Withdrawn"},"color":"#475569","category":"withdrawn"}],"transitions":[{"from":"pending","to":"accepted","reasonRequired":false},{"from":"pending","to":"rejected","reasonRequired":false},{"from":"pending","to":"waitlisted","reasonRequired":false},{"from":"pending","to":"withdrawn","reasonRequired":false},{"from":"accepted","to":"withdrawn","reasonRequired":false},{"from":"rejected","to":"withdrawn","reasonRequired":false},{"from":"waitlisted","to":"accepted","reasonRequired":false},{"from":"waitlisted","to":"rejected","reasonRequired":false},{"from":"waitlisted","to":"withdrawn","reasonRequired":false}]}'::jsonb,
    'system:organization-create', 'Initialize default entry workflow')
  RETURNING id INTO revision_id;
  INSERT INTO entry_workflow_current(organization_id, event_id, workflow_revision_id)
  VALUES (NEW.id, NULL, revision_id);
  RETURN NEW;
END;
$$;
