import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import { AppButton, BottomSheet, Icon, Menu, MenuItem } from '@nennbox/ui';
import { request, type WorkflowView } from './AdminEntriesModel.js';
import { useListWaiver, waiverOpen } from './ListWaiverReceipts.js';
import {
  canRequestQuickAction,
  quickCancellation,
  quickStatusTransitions,
  type OnEntryQuickAction,
} from './entryQuickActions.js';

export function EntryQuickMenu({
  entry,
  name,
  workflow,
  openDetail,
  openStatus,
  onQuickAction,
  onEntryLoaded,
  canMessage = false,
  compact = false,
  open = false,
  onOpenChange,
  onAccept,
  onSelect,
}: {
  compact?: boolean;
  open?: boolean;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onAccept?: (() => void) | undefined;
  onSelect?: (() => void) | undefined;
  onEntryLoaded: (entry: Entry) => void;
  entry: Entry;
  name: string;
  workflow: WorkflowView | null;
  openDetail?: ((id: string) => Promise<void>) | undefined;
  openStatus: () => void;
  onQuickAction?: OnEntryQuickAction | undefined;
  canMessage?: boolean | undefined;
}) {
  const [fresh, setFresh] = useState<{ source: Entry; value: Entry } | null>(
    null,
  );
  const [error, setError] = useState('');
  const scope = useRef<AbortController | null>(null);
  useEffect(() => () => scope.current?.abort(), []);
  const current = fresh?.source === entry ? fresh.value : entry;
  const waiver = useListWaiver();
  const cancel = quickCancellation(current, workflow);
  const load = async (open: boolean) => {
    scope.current?.abort();
    if (!open) return;
    setError('');
    const controller = new AbortController();
    scope.current = controller;
    try {
      const response = await request(
        `/admin/entries/${encodeURIComponent(entry.id)}`,
        {
          signal: controller.signal,
        },
      );
      if (!response.ok) throw new Error();
      const parsed = EntryResponse.safeParse(await response.json());
      if (!parsed.success || parsed.data.id !== entry.id) throw new Error();
      if (!controller.signal.aborted) {
        setFresh({ source: entry, value: parsed.data });
        onEntryLoaded(parsed.data);
      }
    } catch {
      if (!controller.signal.aborted) {
        setFresh(null);
        setError('Aktionen konnten nicht geladen werden.');
      }
    }
  };
  const loadCompact = useEffectEvent(() => void load(true));
  useEffect(() => {
    const timer =
      compact && open ? window.setTimeout(loadCompact, 0) : undefined;
    return () => {
      window.clearTimeout(timer);
      if (compact) scope.current?.abort();
    };
  }, [compact, open, entry]);
  const items = (
    <>
      {onAccept && <MenuItem onClick={onAccept}>Zulassen</MenuItem>}
      {onSelect && <MenuItem onClick={onSelect}>Auswählen</MenuItem>}
      {waiver.canMark && waiverOpen(current) && (
        <MenuItem
          disabled={waiver.busy}
          onClick={() => void waiver.mark([entry])}
        >
          Haftverzicht erhalten
        </MenuItem>
      )}
      {openDetail && (
        <MenuItem shortcut="Enter" onClick={() => void openDetail(entry.id)}>
          <Icon name="next" />
          Öffnen
        </MenuItem>
      )}
      {quickStatusTransitions(current, workflow).length > 0 && (
        <MenuItem shortcut="S" onClick={openStatus}>
          <Icon name="approval" />
          Status ändern
        </MenuItem>
      )}
      {onQuickAction &&
        canRequestQuickAction(
          current,
          { kind: 'message' },
          workflow,
          canMessage,
        ) && (
          <>
            <MenuItem
              shortcut="M"
              onClick={() => onQuickAction(entry.id, { kind: 'message' })}
            >
              <Icon name="mail" />
              Nachricht senden
            </MenuItem>
            <MenuItem
              onClick={() => onQuickAction(entry.id, { kind: 'documents' })}
            >
              <Icon name="document" />
              Unterlagen anfordern
            </MenuItem>
          </>
        )}
      {onQuickAction && current.availableActions?.includes('start_number') && (
        <MenuItem
          onClick={() => onQuickAction(entry.id, { kind: 'start_number' })}
        >
          <Icon name="list" />
          Startnummer ändern
        </MenuItem>
      )}
      {onQuickAction &&
        (cancel || current.availableActions?.includes('delete')) && (
          <div role="separator" />
        )}
      {onQuickAction && cancel && (
        <MenuItem
          tone="danger"
          onClick={() =>
            onQuickAction(entry.id, { kind: 'cancel', to: cancel.to })
          }
        >
          Nennung absagen …
        </MenuItem>
      )}
      {onQuickAction && current.availableActions?.includes('delete') && (
        <MenuItem
          tone="danger"
          onClick={() => onQuickAction(entry.id, { kind: 'delete' })}
        >
          Nennung löschen …
        </MenuItem>
      )}
      {error && <p role="status">{error}</p>}
    </>
  );
  if (compact)
    return (
      <>
        {/* Keyboard and screenreader counterpart to swipe and long press (#316, #329):
            visually hidden until it receives focus. */}
        <AppButton
          className="nb-mrow-more nb-visually-hidden"
          tone="secondary"
          onClick={() => {
            onOpenChange?.(true);
          }}
          aria-label={`Weitere Aktionen für ${name}`}
        >
          Mehr
        </AppButton>
        <BottomSheet
          open={open}
          title={`Aktionen für ${name}`}
          closeLabel="Schließen"
          onClose={() => onOpenChange?.(false)}
        >
          <div
            className="nb-mrow-compact-menu"
            role="menu"
            aria-label={`Weitere Aktionen für ${name}`}
            onKeyDown={(event) => {
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
                return;
              event.preventDefault();
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  '[role="menuitem"]:not(:disabled)',
                ),
              );
              const index = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : (index +
                        (event.key === 'ArrowUp' ? -1 : 1) +
                        buttons.length) %
                      buttons.length;
              buttons[next]?.focus();
            }}
            onClickCapture={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest('button:not(:disabled)')
              )
                onOpenChange?.(false);
            }}
          >
            {items}
          </div>
        </BottomSheet>
      </>
    );
  return (
    <Menu
      label={`Weitere Aktionen für ${name}`}
      onOpenChange={(open) => void load(open)}
    >
      {items}
    </Menu>
  );
}
