import { pendingChangeText } from './pendingChangeText.js';
import { useState } from 'react';
import { EntryQuickMenu } from './EntryQuickMenu.js';
import {
  quickStatusTransitions,
  type OnEntryQuickAction,
} from './entryQuickActions.js';
import { AppButton, BottomSheet, MobileEntryRow } from '@nennbox/ui';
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
  onChangeStatus,
  onQuickAction,
  canMessage,
  canWrite = false,
  approvals = false,
}: {
  approvals?: boolean;
  canWrite?: boolean;
  canMessage?: boolean | undefined;
  onQuickAction?: OnEntryQuickAction | undefined;
  onChangeStatus: (entry: Entry, status: string) => Promise<void>;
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [fresh, setFresh] = useState<{ source: Entry; value: Entry } | null>(
    null,
  );
  const current = fresh?.source === entry ? fresh.value : entry;
  const accept = canWrite
    ? quickStatusTransitions(current, workflow).find((edge) =>
        workflow?.statuses.some(
          (status) =>
            (status.id ?? status.key) === edge.to &&
            status.category === 'accepted',
        ),
      )
    : undefined;
  const requestAccept = accept ? () => setConfirm(true) : undefined;
  const details = entry.adminDetails;
  const name = details?.driver.name ?? 'Name nicht verfügbar';
  const status = workflow?.statuses.find(
    (item) => (item.id ?? item.key) === entry.acceptanceStatus,
  );
  return (
    <MobileEntryRow
      number={assignedNumber(entry)}
      numberLabel={numberWish(entry)}
      imageUrl={details?.vehicle.imageUrl ?? null}
      name={name}
      detail={
        details?.eventClass.name ??
        classes.find((item) => item.id === entry.classId)?.name ??
        '—'
      }
      requested={approvals ? pendingChangeText(entry) : null}
      status={status?.labels.de ?? entry.acceptanceStatus}
      tone={statusTone(status?.category)}
      missing={approvals ? [] : mobileEntryMissing(entry, warnings)}
      dimmed={['rejected', 'withdrawn'].includes(status?.category ?? '')}
      opened={opened}
      selecting={selecting}
      checked={checked}
      selectLabel={`${name} auswählen`}
      openActionId={entry.id}
      onOpen={() => void (openDetail ?? openEntry)(entry.id)}
      onToggle={() => onToggle(entry.id)}
      onLongPress={() => onStartSelecting(entry.id)}
      swipeRight={
        requestAccept
          ? { label: 'Zulassen', onAction: requestAccept }
          : undefined
      }
      swipeLeft={{ label: 'Mehr', onAction: () => setMoreOpen(true) }}
      menu={
        <EntryQuickMenu
          compact
          open={moreOpen}
          onOpenChange={setMoreOpen}
          entry={entry}
          name={name}
          workflow={workflow}
          onEntryLoaded={(value) => setFresh({ source: entry, value })}
          openDetail={openDetail ?? openEntry}
          openStatus={() => void (openDetail ?? openEntry)(entry.id)}
          onQuickAction={onQuickAction}
          canMessage={canMessage}
          onAccept={requestAccept}
          onSelect={() => onStartSelecting(entry.id)}
        />
      }
    >
      <BottomSheet
        open={confirm && Boolean(accept) && !selecting}
        title="Nennung zulassen?"
        closeLabel="Abbrechen"
        onClose={() => setConfirm(false)}
        footer={
          <>
            <AppButton tone="secondary" onClick={() => setConfirm(false)}>
              Abbrechen
            </AppButton>
            <AppButton
              tone="primary"
              onClick={() => {
                setConfirm(false);
                if (accept) void onChangeStatus(current, accept.to);
              }}
            >
              Zulassen
            </AppButton>
          </>
        }
      >
        <p>
          {name}: Zulassung bestätigen. Mögliche Benachrichtigungen werden über
          den bestehenden Statusablauf versandt.
        </p>
      </BottomSheet>
    </MobileEntryRow>
  );
}
