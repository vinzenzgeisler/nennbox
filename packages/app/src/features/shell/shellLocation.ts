import { readAdminRoute } from './adminRoute.js';
import type { View } from './navigationRegistry.js';

export function initialShellView(fallback: View): View {
  if (typeof window === 'undefined') return fallback;
  const route = readAdminRoute();
  if (route) return route.view;
  if (window.location.hash.startsWith('#legal-texts')) return 'account';
  if (window.location.hash.startsWith('#settings/')) {
    const section = window.location.hash.slice(10).split('/')[0];
    return section === 'setup' ||
      section === 'workflow' ||
      section === 'modules'
      ? section
      : 'account';
  }
  return /\/tickets\/?$/.test(window.location.pathname) ? 'tickets' : fallback;
}

export function clearLegalHash(): void {
  if (
    !window.location.hash.startsWith('#legal-texts') &&
    !window.location.hash.startsWith('#settings/')
  )
    return;
  const url = new URL(window.location.href);
  url.hash = '';
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
