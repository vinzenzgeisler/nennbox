import type { ReactNode } from 'react';
import type { View } from './navigationRegistry.js';
import type { EventOption } from './ShellEventPicker.js';
import type { EntryResponse as Entry } from '@nennbox/contracts';
export interface AppShellProps {
  initialView?: View;
  onNewEvent?: () => void;
  children:
    ReactNode | ((view: View, navigate: (id: string) => void) => ReactNode);
  canManageModules?: boolean;
  permissions?: readonly string[];
  previewOpen?: boolean;
  detailOpen?: boolean;
  /** `organization` replaces the role under the name once it is known. */
  identity?: { name: string; role: string; organization?: string } | null;
  onClosePreview?: () => void;
  activeEvent?: string;
  events?: EventOption[];
  entryCount?: number;
  onEventChange?: (id: string) => void;
  messageEntryId?: string | null;
  onClearMessageSelection?: () => void;
  entriesNavigationRevision?: number;
  /** Opens the entries filtered by a text typed into „Suchen und springen“. */
  onEntrySearch?: (search: string) => void;
  onEntrySelect?: (entry: Entry) => void;
}
