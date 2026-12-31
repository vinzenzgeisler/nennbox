import { AppSettingsNav } from '@nennbox/ui';
import { settingsSectionOffered, settingsSections } from './settingsIndex.js';
import {
  useEventScoped,
  useSessionPermission,
} from '../shell/SessionPermissions.js';

/** Sub-items that unfold below the active settings item, inside the same menu. */
export type SettingsSubItems = {
  items: ReadonlyArray<{ id: string; label: string }>;
  activeId: string;
  onSelect: (id: string) => void;
};

/** The same local navigation is used by embedded and routed settings editors. */
export function SettingsNavigation({
  activeId,
  canManageModules,
  onSelect,
  sub,
  navRef,
}: {
  activeId: string;
  canManageModules: boolean;
  onSelect: (id: string) => void;
  sub?: SettingsSubItems;
  navRef?: React.Ref<HTMLElement>;
}) {
  const canManageMemory = useSessionPermission('organization:update');
  const eventScoped = useEventScoped();
  const subIds = sub?.items.map((item) => item.id) ?? [];
  return (
    <AppSettingsNav
      {...(navRef ? { navRef } : {})}
      items={settingsSections
        .filter((item) => item.id !== 'modules' || canManageModules)
        .filter((item) => item.id !== 'memory' || canManageMemory)
        .filter((item) => settingsSectionOffered(item.id, eventScoped))
        .map((item) => ({
          id: item.id,
          label: item.title,
          ...(sub && item.id === activeId ? { children: sub.items } : {}),
        }))}
      activeId={sub && subIds.includes(sub.activeId) ? sub.activeId : activeId}
      onSelect={(id) =>
        sub && subIds.includes(id) ? sub.onSelect(id) : onSelect(id)
      }
    />
  );
}
