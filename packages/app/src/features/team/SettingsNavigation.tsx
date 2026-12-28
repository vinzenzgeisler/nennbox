import { AppSettingsNav } from '@nennbox/ui';
import { settingsSections } from './settingsIndex.js';

/** The same local navigation is used by embedded and routed settings editors. */
export function SettingsNavigation({
  activeId,
  canManageModules,
  onSelect,
}: {
  activeId: string;
  canManageModules: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <AppSettingsNav
      items={[
        { id: 'overview', label: 'Alle Einstellungen' },
        ...settingsSections
          .filter((item) => item.id !== 'modules' || canManageModules)
          .map((item) => ({ id: item.id, label: item.title })),
      ]}
      activeId={activeId}
      onSelect={onSelect}
    />
  );
}
