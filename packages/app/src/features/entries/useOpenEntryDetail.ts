import { useCallback, useEffect, useRef } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';

/** Loads a row first, then opens its detail after the selected record is ready. */
export function useOpenEntryDetail(
  selected: Entry | null,
  openEntry: (id: string) => Promise<void>,
  openDetail: () => void,
) {
  const pendingId = useRef<string | null>(null);
  const deepLink = useRef(
    new URLSearchParams(window.location.search).get('entryId'),
  );
  useEffect(() => {
    const id = deepLink.current;
    if (!id) return;
    deepLink.current = null;
    pendingId.current = id;
    void openEntry(id);
  }, [openEntry]);
  useEffect(() => {
    if (pendingId.current && selected?.id === pendingId.current) {
      pendingId.current = null;
      openDetail();
    }
  }, [selected, openDetail]);
  return useCallback(
    async (id: string) => {
      if (selected?.id === id) {
        pendingId.current = null;
        openDetail();
        return;
      }
      pendingId.current = id;
      await openEntry(id);
    },
    [openEntry, selected?.id, openDetail],
  );
}
