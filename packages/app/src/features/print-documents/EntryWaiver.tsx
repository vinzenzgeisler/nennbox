import { useEffect, useRef, useState } from 'react';
import { Checkbox } from '@nennbox/ui';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import { request } from '../entries/AdminEntriesModel.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { printPath } from './printApi.js';

export function waiverReceived(entry: Entry): boolean {
  return (
    (entry as Entry & { waiverReceived?: boolean }).waiverReceived === true
  );
}
export function EntryWaiver({
  entry,
  onUpdated,
}: {
  entry: Entry;
  onUpdated: (entry: Entry) => void;
}) {
  const canWrite = useSessionPermission('entry:inspect');
  const [busy, setBusy] = useState(false);
  const [pendingReceived, setPendingReceived] = useState(false);
  const [error, setError] = useState('');
  const scope = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, [entry.id]);
  async function change(received: boolean) {
    if (busy || !scope.current) return;
    const signal = scope.current.signal;
    setPendingReceived(received);
    setBusy(true);
    setError('');
    try {
      const response = await request(
        `${printPath(entry.eventId)}/entries/${encodeURIComponent(entry.id)}/waiver`,
        {
          method: 'PATCH',
          body: JSON.stringify({ received }),
          signal,
        },
      );
      if (!response.ok) throw new Error();
      const detail = await request(
        `/admin/entries/${encodeURIComponent(entry.id)}`,
        { signal },
      );
      if (!detail.ok) throw new Error();
      const updated = EntryResponse.parse(await detail.json());
      if (!signal.aborted) onUpdated(updated);
    } catch {
      if (!signal.aborted)
        setError(
          'Haftverzicht konnte nicht aktualisiert werden. Bitte erneut versuchen.',
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <div>
      {canWrite ? (
        <Checkbox
          label="Unterschriebener Haftverzicht eingegangen"
          checked={busy ? pendingReceived : waiverReceived(entry)}
          disabled={busy}
          onChange={(event) => void change(event.target.checked)}
        />
      ) : (
        <p>
          Haftverzicht: {waiverReceived(entry) ? 'Eingegangen' : 'Ausstehend'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
