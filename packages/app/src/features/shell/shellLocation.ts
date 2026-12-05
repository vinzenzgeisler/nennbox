import type { View } from './navigationRegistry.js';

export function initialShellView(fallback: View): View {
  if (typeof window === 'undefined') return fallback;
  if (window.location.hash.startsWith('#legal-texts')) return 'account';
  return /\/tickets\/?$/.test(window.location.pathname) ? 'tickets' : fallback;
}
