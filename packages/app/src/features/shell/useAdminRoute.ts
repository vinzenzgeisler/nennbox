import { useMemo, useSyncExternalStore } from 'react';
import { parseAdminRoute } from './adminRoute.js';
function subscribe(update: () => void) {
  window.addEventListener('popstate', update);
  window.addEventListener('nennbox:navigate', update);
  window.addEventListener('hashchange', update);
  return () => {
    window.removeEventListener('popstate', update);
    window.removeEventListener('nennbox:navigate', update);
    window.removeEventListener('hashchange', update);
  };
}
export function useAdminRoute() {
  const href = useSyncExternalStore(
    subscribe,
    () => window.location.href,
    () => 'https://nennbox.invalid/app',
  );
  return useMemo(() => {
    const url = new URL(href);
    return parseAdminRoute(url.pathname, url.search);
  }, [href]);
}
