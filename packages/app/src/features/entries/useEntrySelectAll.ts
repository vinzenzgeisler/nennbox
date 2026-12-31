import { useCallback, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';

type Selection = { eventId: string; ids: Set<string> };

/**
 * Select-all for the desktop list. The scope is what the list shows right now: the loaded
 * page after the warning filter, never entries that are not on screen.
 */
export function useEntrySelectAll(
  eventId: string,
  visibleItems: readonly Entry[],
  selectedIds: ReadonlySet<string>,
  setSelection: Dispatch<SetStateAction<Selection>>,
  enabled: boolean,
) {
  const selectedCount = visibleItems.filter((item) =>
    selectedIds.has(item.id),
  ).length;
  const state =
    selectedCount === 0
      ? 'none'
      : selectedCount === visibleItems.length
        ? 'all'
        : 'some';
  const setVisible = useCallback(
    (on: boolean) =>
      setSelection((current) => {
        const ids = new Set(current.eventId === eventId ? current.ids : []);
        for (const item of visibleItems)
          if (on) ids.add(item.id);
          else ids.delete(item.id);
        return { eventId, ids };
      }),
    [eventId, visibleItems, setSelection],
  );
  const selectAll = useCallback(() => setVisible(true), [setVisible]);
  const empty = visibleItems.length === 0;
  useEffect(() => {
    if (!enabled || empty) return;
    const onKeys = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.key.toLowerCase() !== 'a' ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey
      )
        return;
      const target = event.target;
      // Page-wide on the desktop list; editing and modal surfaces keep their native shortcut.
      if (
        !(target instanceof Element) ||
        target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]',
        ) ||
        document.querySelector('dialog[open], [role=dialog]')
      )
        return;
      event.preventDefault();
      selectAll();
    };
    document.addEventListener('keydown', onKeys);
    return () => document.removeEventListener('keydown', onKeys);
  }, [enabled, empty, selectAll]);
  return {
    state,
    count: visibleItems.length,
    selectAll,
    setVisible,
  } as const;
}
