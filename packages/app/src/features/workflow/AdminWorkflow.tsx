import { adminFetch } from '../../auth.js';
import { useEffect, useState } from 'react';
import {
  WorkflowMigrationConfirmation,
  type MigrationPlan,
} from './WorkflowMigrationConfirmation.js';
import { WorkflowEditor } from './WorkflowEditor.js';

export type Event = { id: string; name: string };
export type Status = {
  id?: string;
  key: string;
  labels: { de: string; en: string };
  color: string;
  category: string;
  meaning?: string;
  notificationTemplate?: 'accepted' | 'rejected' | undefined;
};
export type Transition = {
  from: string;
  to: string;
  reasonRequired: boolean;
  permission?: string;
  roles?: Array<'admin' | 'member'> | undefined;
  notify?: boolean;
  reopen?: boolean;
};
export type Workflow = {
  version: number;
  statuses: Status[];
  transitions: Transition[];
};
export type Revision = { id: string; version: number; workflow: Workflow };

export function AdminWorkflow({
  eventId,
  events,
}: {
  eventId: string;
  events: Event[];
}) {
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState<Revision | null>(null);
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    // Never expose a previous event's draft after a failed or empty selection.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRevision(null);
    setPlan(null);
    setMapping({});
    setDraft('');
    setReason('');
    if (!eventId) return;
    const abort = new AbortController();
    let active = true;
    // Loading state is scoped to this event-bound request.
    setLoading(true);
    setMessage('');
    adminFetch(
      `/admin/events/${encodeURIComponent(eventId)}/registration-workflow`,
      { credentials: 'same-origin', cache: 'no-store', signal: abort.signal },
    )
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            response.status === 403
              ? 'Du darfst den Nennungsablauf dieser Veranstaltung nicht ansehen.'
              : 'Der Nennungsablauf konnte nicht geladen werden.',
          );
        return response.json() as Promise<Revision>;
      })
      .then((value) => {
        if (!active) return;
        const workflow = {
          ...value.workflow,
          statuses: value.workflow.statuses.map((status) => ({
            ...status,
            id: status.id ?? status.key,
          })),
        };
        setRevision({ ...value, workflow });
        setDraft(JSON.stringify(workflow, null, 2));
        setMessage('');
      })
      .catch((error: Error) => {
        if (active && error.name !== 'AbortError') setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [eventId]);
  async function save(confirm = false) {
    if (loading || !revision || !eventId) return;
    let workflow: Workflow;
    try {
      workflow = JSON.parse(draft) as Workflow;
    } catch {
      setMessage('Der Nennungsablauf ist ungültig.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (!confirm || !plan) {
        const response = await adminFetch(
          `/admin/events/${encodeURIComponent(eventId)}/registration-workflow/preview`,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              workflow,
              expectedRevisionId: revision.id,
              statusMapping: mapping,
            }),
          },
        );
        const result = (await response.json()) as MigrationPlan & {
          error?: string;
          details?: string[];
        };
        if (!response.ok)
          throw new Error(
            result.details?.join(' · ') ??
              result.error ??
              'Vorschau fehlgeschlagen',
          );
        setPlan(result);
        return;
      }
      if (plan.errors.length) return;
      const response = await adminFetch(
        `/admin/events/${encodeURIComponent(eventId)}/registration-workflow`,
        {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            workflow,
            reason,
            expectedRevisionId: revision.id,
            migration: {
              statusMapping: mapping,
              expectedAffectedEntries: plan.affectedEntries,
              expectedFingerprint: plan.fingerprint,
            },
          }),
        },
      );
      const result = (await response.json()) as Revision & {
        details?: string[];
      };
      if (!response.ok) {
        setPlan(null);
        if (response.status === 409) {
          const latest = await adminFetch(
            `/admin/events/${encodeURIComponent(eventId)}/registration-workflow`,
            { cache: 'no-store' },
          );
          if (latest.ok) setRevision((await latest.json()) as Revision);
        }
        throw new Error(
          result.details?.join(' · ') ??
            (response.status === 403
              ? 'Du darfst den Nennungsablauf nicht aktivieren.'
              : 'Der Nennungsablauf konnte nicht geprüft oder aktiviert werden.'),
        );
      }
      setPlan(null);
      setRevision(result);
      setDraft(JSON.stringify(result.workflow, null, 2));
      setReason('');
      setMessage(
        'Version ' + result.version + ' des Nennungsablaufs aktiviert.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Der Nennungsablauf konnte nicht aktiviert werden.',
      );
    } finally {
      setBusy(false);
    }
  }
  const workflow = (() => {
    try {
      return JSON.parse(draft) as Workflow;
    } catch {
      return null;
    }
  })();
  function updateWorkflow(next: Workflow) {
    setPlan(null);
    setDraft(JSON.stringify(next, null, 2));
  }
  function updateStatus(index: number, patch: Partial<Status>) {
    if (!workflow) return;
    const statuses = workflow.statuses.map((status, i) =>
      i === index
        ? { ...status, ...patch, id: status.id ?? status.key }
        : status,
    );
    updateWorkflow({ ...workflow, statuses });
  }

  function updateTransition(index: number, patch: Partial<Transition>) {
    if (!workflow) return;
    const transitions = workflow.transitions.map((edge, i) => {
      if (i !== index) return edge;
      const next = { ...edge, ...patch };
      if (patch.permission === '') delete next.permission;
      if (patch.roles?.length === 0) delete next.roles;
      return next;
    });
    updateWorkflow({ ...workflow, transitions });
  }
  return (
    <>
      <WorkflowEditor
        eventId={eventId}
        events={events}
        loading={loading}
        workflow={workflow}
        revision={revision}
        updateStatus={updateStatus}
        updateWorkflow={updateWorkflow}
        updateTransition={updateTransition}
        reason={reason}
        setReason={setReason}
        busy={busy}
        save={() => save()}
        message={message}
      />
      {plan && workflow && (
        <WorkflowMigrationConfirmation
          plan={plan}
          workflow={workflow}
          mapping={mapping}
          changeMapping={(next) => {
            setMapping(next);
            setPlan(null);
          }}
          confirm={() => save(true)}
          busy={busy}
        />
      )}
    </>
  );
}

export { defaultWorkflow } from './default-workflow.js';
