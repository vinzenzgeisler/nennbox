// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DataTable, TabList } from '@nennbox/ui';
import { entryColumnHeaders } from './EntryColumnHeaders.js';
import { AdminEntryFilters } from './AdminEntryFilters.js';
import { entryListTabs } from './entryListTabs.js';
import { useEntryFilters } from './useEntryFilters.js';
import { applyEntrySort, type WorkflowView } from './AdminEntriesModel.js';

const classes = [
  { id: 'm4', name: 'M4 · 250' },
  { id: 'm5', name: 'M5 · 500' },
];
const workflow: WorkflowView = {
  statuses: [
    {
      key: 'submitted',
      labels: { de: 'Eingegangen', en: 'Submitted' },
      color: '',
      category: 'submitted',
    },
  ],
  transitions: [],
};
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const clear = vi.fn();
const noFilters = {};
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function mount(locale: 'de' | 'en' = 'de') {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/?page=3&search=Honda');
  function Harness() {
    const filters = useEntryFilters('event', noFilters, 0, clear);
    const { draft, setDraft, applied, page, setPage, setApplied } = filters;
    const changeSort = (sort: string, direction = 'desc') =>
      applyEntrySort(sort, direction, setDraft, setPage, clear, setApplied);
    const { tabs, selectedTab } = entryListTabs(draft, workflow, {});
    return (
      <>
        <AdminEntryFilters
          draft={draft}
          setDraft={setDraft}
          classes={classes}
          changeSort={changeSort}
          tabs={
            <TabList
              label="Status"
              tabs={tabs}
              selected={selectedTab}
              onChange={(id) =>
                setDraft((current) => ({
                  ...current,
                  acceptanceStatus: id === 'all' ? '' : id,
                }))
              }
            />
          }
        />
        <DataTable
          headers={['Nennung', 'Klasse', 'Status', 'Vollständigkeit']}
          headerCells={entryColumnHeaders({
            draft,
            setDraft,
            changeSort,
            classes,
            workflow,
            locale,
          })}
        >
          <tr>
            <td>Row</td>
          </tr>
        </DataTable>
        <output>{JSON.stringify({ applied, page })}</output>
      </>
    );
  }
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
}
const column = (index: number) => host.querySelectorAll('th')[index]!;
function choose(index: number, label: string) {
  act(() => column(index).querySelector('summary')!.click());
  expect(column(index).querySelector('details')!.open).toBe(true);
  const button = [...column(index).querySelectorAll('button')].find(
    (item) => item.textContent?.replace('✓', '') === label,
  )!;
  expect(button).toBeDefined();
  act(() => button.click());
  act(() => vi.advanceTimersByTime(200));
}
const state = () => JSON.parse(host.querySelector('output')!.textContent!);

it('shares class selection and reset with the filter bar, URL and existing page reset', () => {
  mount();
  choose(1, 'M4 · 250');
  expect(state().applied.classId).toBe('m4');
  expect(state().applied.search).toBe('Honda');
  expect(state().page).toBe(1);
  expect(clear).toHaveBeenCalled();
  expect(new URLSearchParams(location.search).get('classId')).toBe('m4');
  expect(host.querySelector<HTMLSelectElement>('select')!.value).toBe('m4');
  expect(column(1).querySelector('summary small')?.textContent).toBe(
    'M4 · 250',
  );
  act(() =>
    host
      .querySelector<HTMLButtonElement>(
        '[aria-label="Klassenfilter entfernen"]',
      )!
      .click(),
  );
  expect(column(1).querySelector('summary small')).toBeNull();
  const select = host.querySelector('select')!;
  act(() => {
    select.value = 'm5';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(column(1).querySelector('summary small')?.textContent).toBe(
    'M5 · 500',
  );
  choose(1, 'Spaltenfilter zurücksetzen');
  expect(state().applied.classId).toBe('');
});

it('shares workflow status with tabs and keeps both sort directions reachable', () => {
  mount();
  choose(2, 'Eingegangen');
  expect(state().applied.acceptanceStatus).toBe('submitted');
  expect(
    host.querySelector('[role=tab][aria-selected=true]')?.textContent,
  ).toContain('Eingegangen');
  choose(2, 'Aufsteigend sortieren');
  expect(state().applied).toMatchObject({
    sort: 'acceptanceStatus',
    direction: 'asc',
  });
  choose(2, 'Absteigend sortieren');
  expect(state().applied.direction).toBe('desc');
  choose(2, 'Spaltenfilter zurücksetzen');
  expect(state().applied.acceptanceStatus).toBe('');
  choose(0, 'Wunschstartnummer: Aufsteigend sortieren');
  expect(state().applied).toMatchObject({
    sort: 'requestedStartNumber',
    direction: 'asc',
  });
});

it('uses only existing completeness filters and resets just that column', () => {
  mount();
  choose(1, 'M4 · 250');
  choose(3, 'Bezahlt');
  choose(3, 'Pflichtunterlagen fehlen');
  choose(3, 'Ausstehend');
  expect(state().applied).toMatchObject({
    paymentStatus: 'paid',
    missingDocuments: 'true',
    waiverReceived: 'false',
  });
  expect(column(3).querySelector('summary small')?.textContent).toBe(
    'Bezahlt · Pflichtunterlagen fehlen · Ausstehend',
  );
  expect(host.textContent).toContain('Zahlung: Bezahlt');
  choose(3, 'Spaltenfilter zurücksetzen');
  expect(state().applied).toMatchObject({
    classId: 'm4',
    paymentStatus: '',
    missingDocuments: '',
    waiverReceived: '',
  });
});

it('provides English column controls and workflow labels', () => {
  mount('en');
  expect(column(3).querySelector('summary')?.textContent).toBe('Completion ▾');
  choose(2, 'Submitted');
  expect(column(2).querySelector('summary small')?.textContent).toBe(
    'Submitted',
  );
  choose(2, 'Reset column filters');
  choose(0, 'Received date: Sort descending');
  expect(state().applied).toMatchObject({
    sort: 'createdAt',
    direction: 'desc',
  });
});
