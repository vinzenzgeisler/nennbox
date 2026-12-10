import { useState } from 'react';
import { BottomSheet, MobileEntryRow, SheetOptions } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { EntryWarning } from './warnings/entryWarnings.js';
import type { WorkflowView } from './AdminEntriesModel.js';
import type { OnEntryQuickAction } from './entryQuickActions.js';
import { EntryQuickMenu } from './EntryQuickMenu.js';
import { assignedNumber, numberWish } from './entryStartNumber.js';
import { mobileEntryMissing } from './mobileEntryMissing.js';
import { statusTone } from './statusTone.js';

/** One compact phone row; status changes run through the same handler as the desktop list. */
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
  onChangeStatus,
  onQuickAction,
  canMessage,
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
  onChangeStatus: (entry: Entry, status: string) => Promise<void>;
  onQuickAction?: OnEntryQuickAction | undefined;
  canMessage?: boolean | undefined;
}) {
  // The menu loads the entry fresh; only that response may offer status changes.
  const [fresh, setFresh] = useState<{ source: Entry; value: Entry } | null>(
    null,
  );
  const [statusOpen, setStatusOpen] = useState(false);
  const capabilities = fresh?.source === entry ? fresh.value : entry;
  const details = entry.adminDetails;
  const name = details?.driver.name ?? 'Name nicht verfügbar';
  const status = workflow?.statuses.find(
    (item) => (item.id ?? item.key) === entry.acceptanceStatus,
  );
  const targets = (workflow?.transitions ?? [])
    .filter(
      (edge) =>
        edge.from === entry.acceptanceStatus &&
        capabilities.availableActions?.includes(`acceptance:${edge.to}`),
    )
    .map((edge) => {
      const target = workflow?.statuses.find(
        (item) => (item.id ?? item.key) === edge.to,
      );
      return {
        key: edge.to,
        label: target?.labels.de ?? edge.to,
        tone: statusTone(target?.category),
      };
    });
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
      menu={
        <EntryQuickMenu
          entry={entry}
          name={name}
          workflow={workflow}
          openDetail={openDetail}
          onQuickAction={onQuickAction}
          canMessage={canMessage}
          onEntryLoaded={(value) => setFresh({ source: entry, value })}
          onSelect={() => onStartSelecting(entry.id)}
          openStatus={() => setStatusOpen(true)}
        />
      }
    >
      <BottomSheet
        open={statusOpen}
        title={`Status ändern: ${name}`}
        closeLabel="Schließen"
        onClose={() => setStatusOpen(false)}
      >
        <SheetOptions
          mode="action"
          label="Neuer Status"
          options={targets}
          onChoose={(key) => {
            setStatusOpen(false);
            void onChangeStatus(entry, key);
          }}
        />
      </BottomSheet>
    </MobileEntryRow>
  );
}
