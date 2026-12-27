// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppButton } from '@nennbox/ui';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdminEntryList, type AdminEntryListProps } from './AdminEntryList.js';
import { MobileFilterSheet } from './MobileEntrySheets.js';
import { initialQuery, type EntryQuery } from './AdminEntriesModel.js';

vi.mock('./warnings/useEntryWarnings.js', () => ({
  useEntryWarnings: () => ({ warnings: [], status: 'ready', retry: vi.fn() }),
}));
vi.mock('../print-documents/PrintDocuments.js', () => ({
  PrintDocuments: ({ selectedIds }: { selectedIds: string[] }) => (
    <AppButton data-print-selection={selectedIds.join(',')}>Drucken</AppButton>
  ),
}));
vi.mock('./EntryChangeApprovals.js', () => ({
  EntryChangeApprovals: () => <p>Sammelfreigaben</p>,
}));
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let query: EntryQuery;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
function Harness({ mobile = false, selectedIds = new Set<string>() }) {
  const [draft, setDraft] = useState(initialQuery);
  useEffect(() => {
    query = draft;
  }, [draft]);
  if (mobile)
    return (
      <MobileFilterSheet
        open
        onClose={vi.fn()}
        draft={draft}
        setDraft={setDraft}
        changeSort={vi.fn()}
        classes={[]}
        warningFilter={{
          value: 'all',
          onChange: vi.fn(),
          disabled: false,
          count: 0,
        }}
        total={0}
        onReset={vi.fn()}
      />
    );
  const props: AdminEntryListProps = {
    eventId: 'event',
    apiState: 'ready',
    draft,
    setDraft,
    changeSort: vi.fn(),
    classes: [],
    workflow: {
      statuses: [
        {
          key: 'pending',
          labels: { de: 'Offen', en: 'Open' },
          color: '',
          category: 'pending',
        },
      ],
      transitions: [],
    },
    counts: { pending: 2 },
    total: 0,
    items: [],
    selected: null,
    selectedIds,
    setSelection: vi.fn(),
    openEntry: vi.fn(),
    onChangeStatus: vi.fn(),
    eligibleSelectedItems: [],
    busy: false,
    clearSelection: vi.fn(),
    bulkAccept: vi.fn(),
    page: 1,
    totalPages: 0,
    setPage: vi.fn(),
  };
  return <AdminEntryList {...props} />;
}
it('keeps desktop printing inside the filter fields and forwards the selected IDs', async () => {
  await act(async () =>
    root.render(<Harness selectedIds={new Set(['entry-1'])} />),
  );
  const print = host.querySelector<HTMLButtonElement>('[data-print-selection]');
  expect(print?.textContent).toBe('Drucken');
  expect(print?.dataset.printSelection).toBe('entry-1');
  expect(print?.closest('.nb-filter-fields')).not.toBeNull();
  expect(host.querySelector('.nb-entry-print-actions')).toBeNull();
});
it('opens collective decisions from the list tab and clears the change filter on status tabs', async () => {
  await act(async () => root.render(<Harness />));
  const tab = [
    ...host.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ].find((item) => item.textContent?.includes('Änderungswünsche'))!;
  expect(tab).toBeDefined();
  await act(async () => tab.click());
  expect(query.pendingChanges).toBe('true');
  expect(query.acceptanceStatus).toBe('');
  expect(host.textContent).toContain('Sammelfreigaben');
  expect(tab.getAttribute('aria-selected')).toBe('true');
  const status = [
    ...host.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ].find((item) => item.textContent?.includes('Offen'))!;
  await act(async () => status.click());
  expect(query.pendingChanges).toBe('');
  expect(query.acceptanceStatus).toBe('pending');
  expect(host.textContent).not.toContain('Sammelfreigaben');
});
it('offers the same pending-change filter in the existing mobile filter sheet', async () => {
  await act(async () => root.render(<Harness mobile />));
  const select = [
    ...document.querySelectorAll<HTMLSelectElement>('select'),
  ].find((item) => item.textContent?.includes('Freigabe ausstehend'))!;
  expect(select).toBeDefined();
  await act(async () => {
    select.value = 'true';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(query.pendingChanges).toBe('true');
});
