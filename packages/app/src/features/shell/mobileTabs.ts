import type { FloatingTab } from '@nennbox/ui';
import { VIEW_TITLES, type View } from './navigationRegistry.js';

/** Views that carry the large title with the account button on the phone. */
export const MAIN_VIEWS: readonly View[] = [
  'overview',
  'entries',
  'payments',
  'messages',
  'tickets',
];

/**
 * The four destinations of the floating bar. Tickets are the second tab under
 * Nachrichten, so the fourth tab leads to Nachrichten (or to Tickets when only
 * those may be read). Documents and settings live in the account sheet.
 */
export function mobileTabs(allowed: (id: View) => boolean): FloatingTab[] {
  const communication: View | null = allowed('messages')
    ? 'messages'
    : allowed('tickets')
      ? 'tickets'
      : null;
  const tabs: Array<[View | null, FloatingTab['glyph']]> = [
    ['overview', 'home'],
    ['entries', 'list'],
    ['payments', 'euro'],
    [communication, 'chat'],
  ];
  return tabs.flatMap(([id, glyph]) =>
    id && allowed(id) ? [{ id, label: VIEW_TITLES[id], glyph }] : [],
  );
}

/** The tab to highlight; Tickets belong to the Nachrichten tab. */
export function currentMobileTab(
  tabs: readonly FloatingTab[],
  view: View,
): string | null {
  const id = view === 'tickets' ? 'messages' : view;
  return tabs.find((tab) => tab.id === id || tab.id === view)?.id ?? null;
}
