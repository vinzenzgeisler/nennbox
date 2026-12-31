// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { AppButton, AppField, DataTable } from '@nennbox/ui';
import { EntryBulkBar } from './EntryBulkBar.js';
import { EntrySelectAllToggle } from './EntrySelectAllToggle.js';
import { confirmLargeSelection } from './confirmLargeSelection.js';
import { useEntrySelectAll } from './useEntrySelectAll.js';

beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());

const items = ['a', 'b', 'c'].map((id) => ({ id }) as Entry);
let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function Harness({ initial = [] as string[] }) {
  const [selection, setSelection] = useState({
    eventId: 'event',
    ids: new Set(initial),
  });
  const all = useEntrySelectAll(
    'event',
    items,
    selection.ids,
    setSelection,
    true,
  );
  return (
    <>
      <AppField aria-label="Suche" />
      <DataTable
        headers={['Auswahl', 'Nennung']}
        headerCells={[<EntrySelectAllToggle key="all" select={all} />]}
      >
        <tr>
          <td>
            <AppButton>Zeile</AppButton>
          </td>
          <td>{[...selection.ids].join(',')}</td>
        </tr>
      </DataTable>
    </>
  );
}
function mount(initial: string[] = []) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initial={initial} />));
  return {
    box: host.querySelector<HTMLInputElement>('thead input')!,
    ids: () => host.querySelector('tbody td:last-child')!.textContent,
    host,
  };
}
const ctrlA = (target: Element) =>
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'a',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });

it('shows empty, partial and full selection in the table head and toggles the shown rows', () => {
  const none = mount();
  expect(none.box.checked).toBe(false);
  expect(none.box.indeterminate).toBe(false);
  act(() => none.box.click());
  expect(none.ids()).toBe('a,b,c');
  expect(none.box.checked).toBe(true);
  act(() => none.box.click());
  expect(none.ids()).toBe('');
  act(() => root!.unmount());
  const some = mount(['b']);
  expect(some.box.checked).toBe(false);
  expect(some.box.indeterminate).toBe(true);
  expect(some.box.getAttribute('aria-label')).toBe(
    'Alle 3 angezeigten Nennungen auswählen',
  );
  act(() => some.box.click());
  expect(some.ids()).toBe('b,a,c');
});

it('selects visible rows with Ctrl+A without focus or prior selection', () => {
  const view = mount();
  const search = view.host.querySelector('input[aria-label="Suche"]')!;
  ctrlA(search);
  expect(view.ids()).toBe('');
  ctrlA(document.body);
  expect(view.ids()).toBe('a,b,c');
  const row = view.host.querySelector('tbody button')!;
  let prevented = false;
  act(() => {
    prevented = !row.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'a',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  expect(prevented).toBe(true);
  expect(view.ids()).toBe('a,b,c');
});

it('supports Cmd+A and preserves native editing and dialog shortcuts', () => {
  const view = mount();
  for (const tag of ['input', 'textarea', 'select', 'div']) {
    const field = document.createElement(tag);
    if (tag === 'div') field.setAttribute('contenteditable', 'true');
    view.host.append(field);
    ctrlA(field);
    expect(view.ids()).toBe('');
  }
  const dialog = document.createElement('dialog');
  dialog.setAttribute('open', '');
  view.host.append(dialog);
  ctrlA(document.body);
  expect(view.ids()).toBe('');
  dialog.remove();
  act(() => {
    const allowed = document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'a',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(allowed).toBe(false);
  });
  expect(view.ids()).toBe('a,b,c');
});

const bar = (selectableCount: number, total: number, allSelected = false) => {
  const selectAll = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <EntryBulkBar
        canWrite
        items={[]}
        total={total}
        selectableCount={selectableCount}
        allSelected={allSelected}
        selectAll={selectAll}
        selectedIds={new Set(['a'])}
        clearSelection={vi.fn()}
        eligibleCount={1}
        busy={false}
        bulkAccept={vi.fn().mockResolvedValue(undefined)}
      />,
    ),
  );
  return { host, selectAll };
};
const button = (host: HTMLElement, label: RegExp) =>
  [...host.querySelectorAll('button')].find((item) =>
    label.test(item.textContent ?? ''),
  );

it('offers select all in the bar and says honestly when only a page is loaded', () => {
  const complete = bar(5, 5);
  act(() => button(complete.host, /^Alle 5 auswählen$/)!.click());
  expect(complete.selectAll).toHaveBeenCalledOnce();
  act(() => root!.unmount());
  const paged = bar(50, 63);
  expect(button(paged.host, /^Alle 50 geladenen auswählen$/)).toBeDefined();
  expect(button(paged.host, /Alle 63/)).toBeUndefined();
  act(() => root!.unmount());
  const full = bar(5, 5, true);
  expect(button(full.host, /auswählen/)).toBeUndefined();
});

it('asks once, naming the count, only above 20 entries', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(confirmLargeSelection(20, 'Zulassen')).toBe(true);
  expect(confirm).not.toHaveBeenCalled();
  expect(confirmLargeSelection(21, 'Zulassen')).toBe(false);
  expect(confirm).toHaveBeenCalledWith('Zulassen für 21 Nennungen auf einmal?');
  confirm.mockReturnValue(true);
  expect(confirmLargeSelection(63, 'Zulassen')).toBe(true);
});
