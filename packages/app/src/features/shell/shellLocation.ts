import type { View } from './navigationRegistry.js';

export function initialShellView(fallback: View): View {
  if (typeof window === 'undefined') return fallback;
  if (window.location.hash.startsWith('#legal-texts')) return 'account';
  return /\/tickets\/?$/.test(window.location.pathname) ? 'tickets' : fallback;
}

export function clearLegalHash(): void {
  if (!window.location.hash.startsWith('#legal-texts')) return;
  const url = new URL(window.location.href);
  url.hash = '';
  window.history.replaceState(window.history.state, '', url);
}
