import { VIEW_TITLES, type View } from './navigationRegistry.js';
import { settingsSections } from '../team/settingsIndex.js';
const englishViews: Record<View, string> = {
  overview: 'Overview',
  entries: 'Entries',
  payments: 'Payments',
  messages: 'Messages',
  tickets: 'Tickets',
  exports: 'Documents',
  account: 'Settings',
  setup: 'Event setup',
  workflow: 'Entry workflow',
  modules: 'Modules',
};
const englishSections: Record<string, string> = {
  setup: 'Event details & classes',
  workflow: 'Entry workflow',
  registration: 'Form',
  documents: 'Documents',
  participant: 'Participant area',
  memory: 'Participant memory',
  payments: 'Payment methods',
  print: 'Print',
  notifications: 'Email templates',
  club: 'Club details',
  legal: 'Legal texts',
  team: 'Team & roles',
  modules: 'Modules',
  domain: 'Domain',
  security: 'Security rules',
};
export const adminViewLabel = (view: View, en: boolean) =>
  en ? englishViews[view] : VIEW_TITLES[view];
export const adminSectionLabel = (section: string, en: boolean) =>
  en
    ? (englishSections[section] ?? 'Settings')
    : (settingsSections.find((item) => item.id === section)?.title ??
      'Einstellungen');
