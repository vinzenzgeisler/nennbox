import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppButton, Icon } from '@nennbox/ui';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import { request } from './AdminEntriesModel.js';
import { confirmLargeSelection } from './confirmLargeSelection.js';
import { completionStates } from './completionStates.js';
import { printPath } from '../print-documents/printApi.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';

/** The waiver is still to be collected: missing, or waiting for the event day. Never when not tracked. */
export const waiverOpen = (entry: Entry): boolean => {
  const state = completionStates(entry)[3];
  return state === 'missing' || state === 'wait';
};

type Marker = {
  canMark: boolean;
  busy: boolean;
  /** Marks each entry as signed, one request each through the existing per-entry endpoint. */
  mark: (
    entries: readonly Entry[],
    onUpdated?: (entry: Entry) => void,
  ) => Promise<number>;
};
const Context = createContext<Marker>({
  canMark: false,
  busy: false,
  mark: async () => 0,
});
export const useListWaiver = () => useContext(Context);

async function setReceipt(entry: Entry, received: boolean) {
  const response = await request(
    `${printPath(entry.eventId)}/entries/${encodeURIComponent(entry.id)}/waiver`,
    { method: 'PATCH', body: JSON.stringify({ received }) },
  );
  return response.ok;
}

/**
 * One place that records the paper waiver from the list menu, the selection bar and
 * "Was fehlt". Authorization and tenant checks stay with the per-entry endpoint
 * (`entry:inspect`); every change is audited there with actor and time.
 */
export type WaiverScope = {
  refresh: () => void;
  notify: (message: string, undo?: () => void) => void;
  fail: (message: string) => void;
};
export function ListWaiverReceipts({
  refresh,
  notify,
  fail,
  children,
}: WaiverScope & { children: ReactNode }) {
  const canMark = useSessionPermission('entry:inspect');
  const [busy, setBusy] = useState(false);
  const mark = useCallback<Marker['mark']>(
    async (entries, onUpdated) => {
      if (!canMark || !entries.length) return 0;
      setBusy(true);
      const done: Entry[] = [];
      try {
        for (const entry of entries)
          if (await setReceipt(entry, true)) done.push(entry);
        if (done.length < entries.length)
          fail(
            `${entries.length - done.length} von ${entries.length} Haftverzichten konnten nicht gespeichert werden. Bitte Liste prüfen.`,
          );
        if (done.length && done.length === 1 && onUpdated) {
          const detail = await request(
            `/admin/entries/${encodeURIComponent(done[0]!.id)}`,
          );
          if (detail.ok) onUpdated(EntryResponse.parse(await detail.json()));
        }
        if (done.length) {
          refresh();
          notify(
            done.length === 1
              ? 'Haftverzicht als unterschrieben markiert'
              : `${done.length} Haftverzichte als unterschrieben markiert`,
            () =>
              void Promise.all(done.map((entry) => setReceipt(entry, false)))
                .then(refresh)
                .then(() => notify('Haftverzicht zurückgenommen')),
          );
        }
        return done.length;
      } catch {
        fail('Haftverzicht konnte nicht gespeichert werden.');
        refresh();
        return done.length;
      } finally {
        setBusy(false);
      }
    },
    [canMark, refresh, notify, fail],
  );
  const value = useMemo(() => ({ canMark, busy, mark }), [canMark, busy, mark]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Selected entries whose waiver is still to be collected, for bulk actions. */
export function useWaiverSelection(
  items: readonly Entry[],
  selectedIds: ReadonlySet<string>,
  clear: () => void,
) {
  const { canMark, busy, mark } = useListWaiver();
  const targets = items.filter(
    (entry) => selectedIds.has(entry.id) && waiverOpen(entry),
  );
  return {
    available: canMark,
    disabled: busy || targets.length === 0,
    label: `Haftverzicht erhalten (${targets.length} von ${selectedIds.size})`,
    run: async () => {
      if (
        !confirmLargeSelection(
          targets.length,
          'Haftverzicht als erhalten markieren',
        )
      )
        return;
      if (await mark(targets)) clear();
    },
  };
}

/** Bulk button of the phone selection mode. */
export function WaiverBulkButton({
  items,
  selectedIds,
  clear,
}: {
  items: readonly Entry[];
  selectedIds: ReadonlySet<string>;
  clear: () => void;
}) {
  const bulk = useWaiverSelection(items, selectedIds, clear);
  if (!bulk.available) return null;
  return (
    <AppButton
      tone="secondary"
      iconOnly
      aria-label={bulk.label}
      title={bulk.label}
      disabled={bulk.disabled}
      onClick={() => void bulk.run()}
    >
      <Icon name="approval" />
    </AppButton>
  );
}
