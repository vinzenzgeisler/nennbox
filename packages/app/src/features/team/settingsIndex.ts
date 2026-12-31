import {
  buildAdminRoute,
  navigateAdmin,
  readAdminRoute,
} from '../shell/adminRoute.js';
import { settingFields } from './settingsFields.js';

export const settingsGroups = [
  {
    title: 'Veranstaltung',
    description: 'Termin, Klassen und Nennungsablauf festlegen.',
  },
  {
    title: 'Nennung & Teilnehmer',
    description: 'Festlegen, was Teilnehmende angeben und ändern dürfen.',
  },
  {
    title: 'Zahlungen & Druck',
    description: 'Zahlungswege und gedruckte Dokumente einrichten.',
  },
  {
    title: 'Kommunikation',
    description: 'Texte und Versandregeln für E-Mails anpassen.',
  },
  {
    title: 'Verein & Team',
    description: 'Absender, Rechtstexte und Zugriffsrechte pflegen.',
  },
  {
    title: 'System',
    description: 'Module, App-Adresse und gemeinsame Sicherheit verwalten.',
  },
];
export const settingsSections = [
  {
    id: 'setup',
    title: 'Eckdaten & Klassen',
    description: 'Datum, Klassen und Startgeld',
    group: 0,
  },
  {
    id: 'workflow',
    title: 'Nennungsablauf',
    description: 'Status, Nummern und Warteliste',
    group: 0,
  },
  {
    id: 'registration',
    title: 'Formular',
    description: 'Felder, Auswahlwerte und Einwilligungen',
    group: 1,
  },
  {
    id: 'documents',
    title: 'Unterlagen',
    description: 'Pflichtdokumente und Abnahme',
    group: 1,
  },
  {
    id: 'participant',
    title: 'Teilnehmerbereich',
    description: 'Änderungsrechte, Bestätigung und Benachrichtigung',
    group: 1,
  },
  {
    id: 'memory',
    title: 'Teilnehmer-Gedächtnis',
    description: 'Freiwillige Wiederverwendung und Aufbewahrung im Verein',
    group: 1,
  },
  {
    id: 'payments',
    title: 'Zahlungsarten',
    description: 'Überweisung, Onlinezahlung und Kasse vor Ort',
    group: 2,
  },
  {
    id: 'print',
    title: 'Druck',
    description: 'Haftverzicht und Stempelkarten',
    group: 2,
  },
  {
    id: 'notifications',
    title: 'E-Mail-Vorlagen',
    description: 'Bestätigung, Zahlung und Erinnerung',
    group: 3,
  },
  {
    id: 'appearance',
    title: 'Erscheinungsbild',
    description: 'Logo, Icon, Farben und Begrüßung',
    group: 4,
  },
  {
    id: 'club',
    title: 'Vereinsdaten',
    description: 'Anschrift, Impressum und Kontakt',
    group: 4,
  },
  {
    id: 'legal',
    title: 'Rechtstexte',
    description: 'Impressum, Datenschutz und Teilnahme',
    group: 4,
  },
  {
    id: 'team',
    title: 'Team & Rollen',
    description: 'Mitglieder und Einladungen',
    group: 4,
  },
  {
    id: 'modules',
    title: 'Module',
    description: 'Funktionen dieser Installation',
    group: 5,
  },
  {
    id: 'domain',
    title: 'Domain',
    description: 'App-Adresse, DNS und HTTPS',
    group: 5,
  },
  {
    id: 'security',
    title: 'Sicherheitsregeln',
    description: 'Sitzungen und erneute Bestätigung',
    group: 5,
  },
] as const;
export type SettingsSection = (typeof settingsSections)[number]['id'];
/**
 * Club-wide areas, and the form editors that still read the club-wide form configuration:
 * members limited to selected events neither see nor reach them.
 */
const clubWideSections: readonly string[] = [
  'registration',
  'participant',
  'team',
  'club',
  'domain',
  'legal',
  'payments',
  'appearance',
  'memory',
  'notifications',
  'modules',
];
export const settingsSectionOffered = (id: string, eventScoped: boolean) =>
  !eventScoped || !clubWideSections.includes(id);
export type SettingEntry = {
  id: string;
  section: SettingsSection;
  label: string;
  keywords: string[];
};
export const settingsIndex: SettingEntry[] = settingsSections.flatMap(
  (section) => [
    {
      id: section.id,
      section: section.id,
      label: section.title,
      keywords: [section.description],
    },
    ...(settingFields[section.id] ?? []).map((label, index) => ({
      id: section.id + '-' + index,
      section: section.id,
      label,
      keywords: [
        section.title,
        ...(label === 'Kasse vor Ort anbieten'
          ? ['Bargeld', 'Kartenzahlung', 'Terminal']
          : []),
        ...(label.startsWith('Bestätigungsfrist')
          ? ['Bestätigungsdauer', 'Nachrücken']
          : []),
      ],
    })),
  ],
);
export function settingTarget(entry: Pick<SettingEntry, 'section' | 'label'>) {
  return 'account:' + entry.section + ':' + encodeURIComponent(entry.label);
}
export function matchesSetting(entry: SettingEntry, query: string) {
  const normalize = (value: string) =>
    value.toLocaleLowerCase('de').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const haystack = normalize([entry.label, ...entry.keywords].join(' '));
  return normalize(query)
    .trim()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
export function readSettingsLocation(): { section: string; field: string } {
  const hash = window.location.hash;
  const route = readAdminRoute();
  if (
    route &&
    ['account', 'setup', 'workflow', 'modules'].includes(route.view) &&
    !hash.startsWith('#settings/')
  )
    return { section: route.section ?? 'overview', field: '' };
  if (hash.startsWith('#legal-texts')) return { section: 'legal', field: '' };
  const [section = 'overview', field = ''] = hash.startsWith('#settings/')
    ? hash.slice(10).split('/')
    : [];
  try {
    return { section, field: decodeURIComponent(field) };
  } catch {
    return { section, field: '' };
  }
}
export function writeSettingsLocation(section: string, field = '') {
  const url = new URL(window.location.href);
  const route = readAdminRoute();
  if (route) {
    navigateAdmin(
      buildAdminRoute({
        eventSlug: route.eventSlug,
        view: 'account',
        ...(section !== 'overview' ? { section } : {}),
      }) +
        (field ? '#settings/' + section + '/' + encodeURIComponent(field) : ''),
    );
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  url.hash =
    section === 'overview'
      ? ''
      : 'settings/' + section + '/' + encodeURIComponent(field);
  window.history.pushState(null, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
