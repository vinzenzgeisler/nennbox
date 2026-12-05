import type { IconName } from '@nennbox/ui';

export type View = keyof typeof VIEW_TITLES;
export const VIEW_TITLES = {
  overview: 'Übersicht',
  exports: 'Dokumente',
  payments: 'Zahlungen',
  entries: 'Nennungen',
  workflow: 'Nennungsablauf',
  setup: 'Veranstaltung einrichten',
  account: 'Einstellungen',
  messages: 'Nachrichten',
  tickets: 'Tickets',
  modules: 'Module',
};
export type NavItem = {
  id: View;
  label: string;
  icon: IconName;
  mobile?: boolean;
  mobileLabel?: string;
};
export const APP_NAVIGATION_REGISTRY: Array<{
  label: string;
  items: NavItem[];
}> = [
  {
    label: 'Tägliche Arbeit',
    items: [
      { id: 'overview', label: 'Übersicht', icon: 'overview' },
      { id: 'entries', label: 'Nennungen', icon: 'list' },
      { id: 'payments', label: 'Zahlungen', icon: 'payment' },
      { id: 'messages', label: 'Nachrichten', icon: 'mail' },
      { id: 'tickets', label: 'Tickets', icon: 'mail' },
      { id: 'exports', label: 'Dokumente', icon: 'export', mobile: false },
    ],
  },
  {
    label: 'Einstellungen',
    items: [
      {
        id: 'account',
        label: 'Einstellungen',
        icon: 'settings',
        mobile: false,
      },
    ],
  },
];

/** Existing editors reachable only through settings and command search. */
export const APP_SETTINGS_TARGETS: NavItem[] = [
  {
    id: 'setup',
    label: 'Veranstaltung einrichten',
    icon: 'calendar',
    mobile: false,
  },
  { id: 'workflow', label: 'Nennungsablauf', icon: 'check', mobile: false },
];
