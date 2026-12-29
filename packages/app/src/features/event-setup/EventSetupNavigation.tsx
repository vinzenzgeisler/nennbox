import { useSyncExternalStore } from 'react';
import { AppSettingsNav, useCompactTouch } from '@nennbox/ui';
import { SettingsNavigation } from '../team/SettingsNavigation.js';

export type SetupView = 'event' | 'portal' | 'numbers' | 'workflow';

export const setupSections: Array<{
  id: string;
  label: string;
  view: SetupView;
}> = [
  { id: 'event-setup-event', label: 'Veranstaltung', view: 'event' },
  { id: 'event-setup-classes', label: 'Klassen und Startgeld', view: 'event' },
  { id: 'event-setup-terms', label: 'Teilnahmebedingungen', view: 'event' },
  {
    id: 'event-setup-organizer',
    label: 'Veranstalter und Zahlung',
    view: 'event',
  },
  {
    id: 'event-setup-arrival',
    label: 'Anreise und Fahrerlager',
    view: 'event',
  },
  { id: 'event-setup-driver-portal', label: 'Fahrer-Portal', view: 'portal' },
  {
    id: 'event-setup-numbers',
    label: 'Startnummern & Warteliste',
    view: 'numbers',
  },
  { id: 'event-setup-workflow', label: 'Nennungsablauf', view: 'workflow' },
  { id: 'event-setup-actions', label: 'Nennung öffnen', view: 'event' },
];

/** The settings item this editor belongs to: „Eckdaten & Klassen“ or „Nennungsablauf“. */
export const setupParent = (view: SetupView) =>
  view === 'workflow' || view === 'numbers' ? 'workflow' : 'setup';

/** Same breakpoint as the settings layout: below it the menu is a flat strip (see app-settings.css). */
const NARROW = '(width < 768px)';
const useNarrow = () =>
  useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia?.(NARROW);
      query?.addEventListener('change', notify);
      return () => query?.removeEventListener('change', notify);
    },
    () => Boolean(window.matchMedia?.(NARROW).matches),
    () => false,
  );

/**
 * One menu for the whole settings area: on desktop the editor's sections unfold below the
 * active settings item. On phones the editor keeps its flat swipe strip.
 */
export function EventSetupNavigation({
  parent,
  activeId,
  archived,
  hasDraft,
  canManageModules,
  navRef,
  onSection,
  onParent,
}: {
  parent: 'setup' | 'workflow';
  activeId: string;
  archived: boolean;
  hasDraft: boolean;
  canManageModules: boolean;
  navRef: React.Ref<HTMLElement>;
  onSection: (id: string) => void;
  onParent: (id: string) => void;
}) {
  const compact = useCompactTouch();
  const narrow = useNarrow();
  const flat = compact || narrow;
  const visible = setupSections.filter(
    (section) =>
      (!archived || section.id === 'event-setup-event') &&
      (section.id !== 'event-setup-terms' || !hasDraft),
  );
  if (flat)
    return (
      <AppSettingsNav
        navRef={navRef}
        items={visible}
        activeId={activeId}
        onSelect={onSection}
      />
    );
  return (
    <SettingsNavigation
      navRef={navRef}
      activeId={parent}
      canManageModules={canManageModules}
      onSelect={onParent}
      sub={{
        items: visible.filter(
          (section) =>
            section.id !== 'event-setup-workflow' &&
            (parent === 'setup' || section.view === 'numbers'),
        ),
        activeId,
        onSelect: onSection,
      }}
    />
  );
}
