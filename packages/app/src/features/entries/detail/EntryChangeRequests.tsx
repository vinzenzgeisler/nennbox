import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EntryResponse,
  type EntryChange,
  type EntryResponse as Entry,
} from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppNotice,
  DetailSection,
  FieldGrid,
  FieldItem,
  ReasonDialog,
} from '@nennbox/ui';
import { useSessionPermission } from '../../shell/SessionPermissions.js';
import { apiRequest } from '../../remote/apiRequest.js';
import { LoadingNotice, RemoteError } from '../../remote/RemoteNotice.js';
import { useRemoteResource } from '../../remote/useRemoteResource.js';
import {
  changeFieldLabels,
  changeValueText,
  decideEntryChange,
  loadEntryChanges,
} from './entryChangeRequests.js';

type Props = {
  entry: Entry;
  busy: boolean;
  onUpdated: (entry: Entry | null, refresh?: boolean) => void;
};

export function EntryChangeRequests(props: Props) {
  const canRead = useSessionPermission('entry:read');
  return canRead ? <RequestsForEntry key={props.entry.id} {...props} /> : null;
}

function RequestsForEntry({ entry, busy, onUpdated }: Props) {
  const canWrite = useSessionPermission('entry:write');
  const load = useCallback(
    (signal: AbortSignal) => loadEntryChanges(entry.id, signal),
    [entry.id],
  );
  const { state, reload } = useRemoteResource(load);
  const scope = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const [saving, setSaving] = useState(false);
  const [rejecting, setRejecting] = useState<EntryChange | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, []);
  async function decide(
    change: EntryChange,
    decision: 'accept' | 'reject',
    reason = '',
  ) {
    const signal = scope.current?.signal;
    if (!canWrite || busy || locked.current || !signal || signal.aborted)
      return;
    if (decision === 'reject' && (!reason.trim() || reason.trim().length > 500))
      return;
    locked.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await decideEntryChange(change.id, decision, reason.trim(), signal);
      if (signal.aborted) return;
      setRejecting(null);
      setNotice(
        decision === 'accept'
          ? 'Änderung übernommen.'
          : 'Änderungsanfrage abgelehnt.',
      );
      reload();
      window.dispatchEvent(new Event('nennbox:entries-changed'));
      // A decision is already persisted even if refreshing the entry then fails.
      try {
        const fresh = await apiRequest(
          `/admin/entries/${encodeURIComponent(entry.id)}`,
          EntryResponse,
          { signal },
        );
        if (!signal.aborted) onUpdated(fresh);
      } catch {
        if (!signal.aborted)
          setError(
            'Die Entscheidung wurde gespeichert, aber die Nennung konnte nicht aktualisiert werden. Bitte öffne sie erneut.',
          );
      }
    } catch (cause) {
      if (!signal.aborted) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Die Entscheidung konnte nicht gespeichert werden.',
        );
        reload();
      }
    } finally {
      if (!signal.aborted) {
        locked.current = false;
        setSaving(false);
      }
    }
  }
  if (state.status === 'loading')
    return <LoadingNotice subject="Die Änderungsanfragen" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Änderungsanfragen"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const pending = state.data.items.filter((item) => item.status === 'pending');
  if (!pending.length && !notice && !error) return null;
  return (
    <DetailSection
      title={`Änderungsanfragen (${pending.length})`}
      action={
        <AppButton tone="ghost" disabled={saving} onClick={reload}>
          Aktualisieren
        </AppButton>
      }
    >
      {notice && <p role="status">{notice}</p>}
      {error && !rejecting && <AppNotice tone="error">{error}</AppNotice>}
      {!canWrite && (
        <p>Du kannst die Anfragen lesen, aber nicht entscheiden.</p>
      )}
      {pending.map((change) => (
        <section
          key={change.id}
          aria-label={`Änderungsanfrage: ${changeFieldLabels[change.fieldKey]}`}
        >
          <h4>{changeFieldLabels[change.fieldKey]}</h4>
          <p>
            Angefragt am {new Date(change.requestedAt).toLocaleString('de-DE')}
          </p>
          <FieldGrid>
            <FieldItem label="Bisher">
              {changeValueText(change.oldValue)}
            </FieldItem>
            <FieldItem label="Beantragt">
              {changeValueText(change.newValue)}
            </FieldItem>
          </FieldGrid>
          {change.effect === 'class' && (
            <AppNotice tone="warning">
              Diese Änderung kann die Klassenzuordnung beeinflussen. Bitte prüfe
              die Klasse nach der Übernahme.
            </AppNotice>
          )}
          {canWrite && (
            <AppActions>
              <AppButton
                disabled={busy || saving}
                onClick={() => void decide(change, 'accept')}
              >
                Änderung übernehmen
              </AppButton>
              <AppButton
                tone="secondary"
                disabled={busy || saving}
                onClick={() => {
                  setError('');
                  setRejecting(change);
                }}
              >
                Ablehnen
              </AppButton>
            </AppActions>
          )}
        </section>
      ))}
      {rejecting && (
        <ReasonDialog
          open
          title={`${changeFieldLabels[rejecting.fieldKey]}: Änderung ablehnen`}
          message="Die Begründung wird dem Teilnehmer mitgeteilt."
          reasonLabel="Begründung (erforderlich)"
          reasonMaxLength={500}
          confirmLabel="Änderung ablehnen"
          confirmTone="danger"
          cancelLabel="Abbrechen"
          closeLabel="Dialog schließen"
          busy={saving || busy}
          error={error}
          onConfirm={(reason) => void decide(rejecting, 'reject', reason)}
          onClose={() => {
            if (!saving) {
              setRejecting(null);
              setError('');
            }
          }}
        />
      )}
    </DetailSection>
  );
}
