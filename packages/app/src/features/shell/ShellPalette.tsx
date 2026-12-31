import { useRegistrationConfig } from '../registration/useRegistrationConfig.js';
import { CommandPalette, type IconName } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { entrySearchCommand, shellCommands } from './shellCommands.js';
import { useHeadingFocusAfterPalette } from './useHeadingFocusAfterPalette.js';
import { usePaletteEntries } from './usePaletteEntries.js';
import type { EventOption } from './ShellEventPicker.js';
import { useEventScoped } from './SessionPermissions.js';
import type { View } from './navigationRegistry.js';

/** „Suchen und springen“: destinations, events and entries; typed text opens the entry search. */
export function ShellPalette({
  open,
  onClose,
  view,
  navigationItems,
  events,
  activeEvent,
  navigate,
  onEventChange,
  onEntrySelect,
  onEntrySearch,
  onClearMessageSelection,
}: {
  open: boolean;
  onClose: () => void;
  view: View;
  navigationItems: Array<{ id: View; label: string; icon: IconName }>;
  events: EventOption[];
  activeEvent: string;
  navigate: (id: string) => void;
  onEventChange?: ((id: string) => void) | undefined;
  onEntrySelect?: ((entry: Entry) => void) | undefined;
  onEntrySearch?: ((search: string) => void) | undefined;
  onClearMessageSelection?: (() => void) | undefined;
}) {
  const eventScoped = useEventScoped();
  const focusHeadingAfterJump = useHeadingFocusAfterPalette(open, view);
  const entryCommands = usePaletteEntries(open, activeEvent, onEntrySelect);
  const { config, loaded } = useRegistrationConfig(
    activeEvent,
    open && navigationItems.some((item) => item.id === 'account'),
  );
  return (
    <CommandPalette
      open={open}
      onClose={onClose}
      items={[
        ...shellCommands({
          navigation: navigationItems,
          eventScoped,
          extraSettings: loaded
            ? config.customFields.map((field) => ({
                id: 'custom-' + field.key,
                section: 'registration' as const,
                label: field.label.de || field.key,
                keywords: [field.label.en, field.key, 'Eigene Felder'],
              }))
            : [],
          events,
          activeEvent,
          navigate: (id) => {
            focusHeadingAfterJump();
            navigate(id);
          },
          changeEvent: (id) => onEventChange?.(id),
        }),
        ...entryCommands,
      ]}
      {...(onEntrySearch
        ? {
            queryItems: entrySearchCommand((search) => {
              focusHeadingAfterJump();
              onClearMessageSelection?.();
              navigate('entries');
              onEntrySearch(search);
            }),
          }
        : {})}
    />
  );
}
