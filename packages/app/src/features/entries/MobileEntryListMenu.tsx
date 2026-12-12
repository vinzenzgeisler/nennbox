import { createPortal } from 'react-dom';
import { Icon, MenuItem } from '@nennbox/ui';
import { PrintDocuments } from '../print-documents/PrintDocuments.js';
import type { EntryQuery } from './AdminEntriesModel.js';

/**
 * The "…" beside the large title of the phone list: select, message to the
 * shown entries, print and print settings. It renders into the header slot.
 */
export function MobileEntryListMenu({
  slot,
  eventId,
  filters,
  selectedIds,
  onSelect,
  onWriteMessage,
}: {
  slot: HTMLElement;
  eventId: string;
  filters: EntryQuery;
  selectedIds: readonly string[];
  onSelect: () => void;
  onWriteMessage?: (() => void) | undefined;
}) {
  return createPortal(
    <PrintDocuments
      key={eventId}
      presentation="menu"
      eventId={eventId}
      filters={filters}
      selectedIds={selectedIds}
      menuLead={
        <>
          <MenuItem onClick={onSelect}>
            <Icon name="check" />
            Auswählen
          </MenuItem>
          {onWriteMessage && (
            <MenuItem onClick={onWriteMessage}>
              <Icon name="mail" />
              Nachricht an die angezeigten Nennungen
            </MenuItem>
          )}
        </>
      }
    />,
    slot,
  );
}
