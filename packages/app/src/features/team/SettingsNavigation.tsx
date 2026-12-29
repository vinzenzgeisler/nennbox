import { AppSettingsNav } from '@nennbox/ui';
import { settingsSections } from './settingsIndex.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';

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
  const canManageMemory = useSessionPermission('organization:update');
  return (
    <AppSettingsNav
      items={[
        ...settingsSections
          .filter((item) => item.id !== 'modules' || canManageModules)
          .filter((item) => item.id !== 'memory' || canManageMemory)
          .map((item) => ({ id: item.id, label: item.title })),
      ]}
      activeId={activeId}
      onSelect={onSelect}
    />
  );
}
