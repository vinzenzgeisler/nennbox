import { useEffect, useRef, useState } from 'react';
import { initialShellView } from './shellLocation.js';
import { buildAdminRoute, navigateAdmin } from './adminRoute.js';
import { useAdminRoute } from './useAdminRoute.js';
import type { View } from './navigationRegistry.js';
export function useShellRouteSelection(
  initialView: View,
  revision: number,
  messageEntryId?: string | null,
  eventSlug?: string,
) {
  const route = useAdminRoute();
  const previous = useRef(revision);
  const [selection, setSelection] = useState({
    view: initialShellView(initialView),
    revision: 0,
  });
  useEffect(() => {
    const update = () =>
      setSelection({ view: initialShellView('account'), revision });
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [revision]);
  useEffect(() => {
    if (previous.current === revision) return;
    previous.current = revision;
    if (eventSlug)
      navigateAdmin(buildAdminRoute({ eventSlug, view: 'entries' }));
  }, [revision, eventSlug]);
  useEffect(() => {
    if (messageEntryId && eventSlug)
      navigateAdmin(buildAdminRoute({ eventSlug, view: 'messages' }));
  }, [messageEntryId, eventSlug]);
  return {
    route,
    setSelection,
    view:
      route?.view ??
      (revision > selection.revision ? 'entries' : selection.view),
  };
}
