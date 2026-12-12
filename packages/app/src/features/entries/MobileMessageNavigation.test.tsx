// @vitest-environment jsdom
import { AppButton } from '@nennbox/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileEntryList } from './MobileEntryList.js';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { initialQuery } from './AdminEntriesModel.js';
import type { AdminEntryListProps } from './AdminEntryList.js';

vi.mock('./AdminMobileEntryRow.js', () => ({
  AdminMobileEntryRow: () => <li>Nennung</li>,
}));
vi.mock('./MobileEntryListMenu.js', () => ({
  MobileEntryListMenu: ({
    onWriteMessage,
    onSelect,
  }: {
    onWriteMessage?: () => void;
    onSelect: () => void;
  }) => (
    <>
      <AppButton onClick={onWriteMessage}>Angezeigte</AppButton>
      <AppButton onClick={onSelect}>Auswählen</AppButton>
    </>
  ),
}));
vi.mock('../print-documents/PrintDocuments.js', () => ({
  PrintDocuments: () => null,
}));
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const onMessage = vi.fn();
const navigate = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function mount() {
  const props = {
    eventId: 'event',
    apiState: 'ready',
    draft: initialQuery,
    setDraft: vi.fn(),
    selectedIds: new Set(['selected-off-page', 'shown']),
    setSelection: vi.fn(),
    counts: { pending: 2 },
    classes: [],
    workflow: null,
    total: 3,
    items: [],
    selected: null,
    openEntry: vi.fn(),
    eligibleSelectedItems: [],
    busy: false,
    clearSelection: vi.fn(),
    bulkAccept: vi.fn(),
    page: 1,
    totalPages: 1,
    setPage: vi.fn(),
    changeSort: vi.fn(),
    onChangeStatus: vi.fn(),
    onMessage,
  } as AdminEntryListProps;
  act(() =>
    root.render(
      <MobileShellContext.Provider
        value={{
          headerSlot: host,
          navigate,
          setSearch: vi.fn(),
        }}
      >
        <MobileEntryList
          {...props}
          visibleItems={
            [
              { id: 'shown' },
              { id: 'also-shown' },
            ] as AdminEntryListProps['items']
          }
          warnings={[]}
          warningsStatus="ready"
          warningsRetry={vi.fn()}
          canWrite
          warningFilter={{
            value: 'all',
            onChange: vi.fn(),
            count: 0,
            disabled: false,
          }}
        />
      </MobileShellContext.Provider>,
    ),
  );
}
const click = (name: string) =>
  act(() => {
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent === name)!
      .click();
  });
it('seeds only displayed entries from the list menu, not a stale selection', () => {
  mount();
  click('Angezeigte');
  expect(onMessage).toHaveBeenCalledWith({ entryIds: ['shown', 'also-shown'] });
  expect(navigate).toHaveBeenCalledWith('messages');
  expect(navigate.mock.invocationCallOrder[0]).toBeLessThan(
    onMessage.mock.invocationCallOrder[0]!,
  );
});
it('seeds the exact selected entries, including selections on another page', () => {
  mount();
  click('Auswählen');
  click('Nachricht');
  expect(onMessage).toHaveBeenCalledWith({
    entryIds: ['selected-off-page', 'shown'],
  });
  expect(navigate).toHaveBeenCalledWith('messages');
  expect(navigate.mock.invocationCallOrder[0]).toBeLessThan(
    onMessage.mock.invocationCallOrder[0]!,
  );
});
