import { useEffect, useRef, useState } from 'react';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import { request } from '../AdminEntriesModel.js';
import { printPath } from '../../print-documents/printApi.js';

/** Paper receipt of the signed waiver: the canonical waiver dimension, set through the print API. */
export function useWaiverReceipt(
  entry: Pick<Entry, 'id' | 'eventId'>,
  onUpdated: (entry: Entry) => void,
) {
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    setError('');
    try {
      const response = await request(
        `${printPath(entry.eventId)}/entries/${encodeURIComponent(entry.id)}/waiver`,
        { method: 'PATCH', body: JSON.stringify({ received }), signal },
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
  return { busy, error, change };
}
