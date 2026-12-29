import { useState } from 'react';
import { useAdminRoute } from '../shell/useAdminRoute.js';
import { navigateAdmin } from '../shell/adminRoute.js';
export function useEntryRouteTab() {
  const [fallback, setFallback] = useState('overview');
  const route = useAdminRoute();
  return [
    route?.entryId ? (route.tab ?? 'overview') : fallback,
    (tab: string) => {
      setFallback(tab);
      if (!route?.entryId) return;
      const query = new URLSearchParams(window.location.search);
      if (tab === 'overview') query.delete('tab');
      else query.set('tab', tab);
      navigateAdmin(
        window.location.pathname + (query.size ? '?' + query.toString() : ''),
      );
    },
  ] as const;
}
