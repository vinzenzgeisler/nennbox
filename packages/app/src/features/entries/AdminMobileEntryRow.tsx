import { MobileEntryRow } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { EntryWarning } from './warnings/entryWarnings.js';
import type { WorkflowView } from './AdminEntriesModel.js';
import { assignedNumber, numberWish } from './entryStartNumber.js';
import { mobileEntryMissing } from './mobileEntryMissing.js';
import { statusTone } from './statusTone.js';

/**
 * One phone row. Tap opens the detail, long press selects. Status changes and
 * the other actions live in the detail's action sheet, not in a menu per row.
 */
export function AdminMobileEntryRow({
  entry,
  warnings,
  opened,
  classes,
  workflow,
  selecting,
  checked,
  onToggle,
  onStartSelecting,
  openEntry,
  openDetail,
}: {
  entry: Entry;
  warnings: EntryWarning[];
  opened: boolean;
  classes: Array<{ id: string; name: string }>;
  workflow: WorkflowView | null;
  selecting: boolean;
  checked: boolean;
  onToggle: (id: string) => void;
  onStartSelecting: (id: string) => void;
  openEntry: (id: string) => Promise<void>;
  openDetail?: ((id: string) => Promise<void>) | undefined;
}) {
  const details = entry.adminDetails;
  const name = details?.driver.name ?? 'Name nicht verfügbar';
  const status = workflow?.statuses.find(
    (item) => (item.id ?? item.key) === entry.acceptanceStatus,
  );
  return (
    <MobileEntryRow
      number={assignedNumber(entry)}
      numberLabel={numberWish(entry)}
      name={name}
      detail={
        details?.eventClass.name ??
        classes.find((item) => item.id === entry.classId)?.name ??
        '—'
      }
      status={status?.labels.de ?? entry.acceptanceStatus}
      tone={statusTone(status?.category)}
      missing={mobileEntryMissing(entry, warnings)}
      dimmed={['rejected', 'withdrawn'].includes(status?.category ?? '')}
      opened={opened}
      selecting={selecting}
      checked={checked}
      selectLabel={`${name} auswählen`}
      openActionId={entry.id}
      onOpen={() => void (openDetail ?? openEntry)(entry.id)}
      onToggle={() => onToggle(entry.id)}
      onLongPress={() => onStartSelecting(entry.id)}
    />
  );
}
