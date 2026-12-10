// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { RuntimeCapabilities } from '../shell/RuntimeCapabilities.js';
import { initialQuery, type EntryQuery } from './AdminEntriesModel.js';
import { MobileEntryList } from './MobileEntryList.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('./AdminEntriesModel.js', async (original) => ({
  ...(await original<object>()),
  request,
}));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  request.mockResolvedValue({ ok: false, status: 500 });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.clearAllMocks();
});

const entry = (id: string, name: string, number: string, over = {}) =>
  ({
    id,
    eventId: 'event',
    classId: 'c1',
    acceptanceStatus: 'pending',
    assignedStartNumber: number,
    requestedStartNumber: number,
    startNumberStatus: 'assigned',
    waiverReceived: true,
    availableActions: ['acceptance:accepted'],
    statusProjection: { dimensions: [{ key: 'payment', meaning: 'open' }] },
    documentProjection: { requiredCount: 1, uploadedRequiredCount: 0 },
    adminDetails: {
      driver: { name },
      vehicle: { make: 'BMW', model: '2002', imageUrl: null },
      eventClass: { name: 'Klasse C' },
    },
    ...over,
  }) as unknown as Entry;
const entries = [
  entry('1', 'Tom Probe', '47'),
  entry('2', 'Anna Muster', '12', { waiverReceived: false }),
];
const workflow = {
  statuses: [
    {
      key: 'pending',
      labels: { de: 'Offen', en: 'Open' },
      category: 'pending',
      color: '',
    },
    {
      key: 'accepted',
      labels: { de: 'Zugelassen', en: 'Accepted' },
      category: 'accepted',
      color: '',
    },
  ],
  transitions: [
    { from: 'pending', to: 'accepted', reasonRequired: false },
    { from: 'accepted', to: 'pending', reasonRequired: false },
  ],
};

function Harness({
  permissions = ['entry:write', 'entry:print'],
  onOpen = vi.fn(),
  onQuery = vi.fn(),
  bulkAccept = vi.fn(),
  onChangeStatus = vi.fn(),
}: {
  permissions?: string[];
  onOpen?: (id: string) => Promise<void> | void;
  onQuery?: (query: EntryQuery) => void;
  bulkAccept?: () => Promise<void> | void;
  onChangeStatus?: (entry: Entry, status: string) => Promise<void> | void;
}) {
  const [draft, setDraft] = useState<EntryQuery>(initialQuery);
  const [selection, setSelection] = useState({
    eventId: 'event',
    ids: new Set<string>(),
  });
  onQuery(draft);
  return (
    <RuntimeCapabilities.Provider value={['documents.print']}>
      <SessionPermissions.Provider value={permissions}>
        <MobileEntryList
          eventId="event"
          apiState="ready"
          draft={draft}
          setDraft={setDraft}
          changeSort={vi.fn()}
          classes={[{ id: 'c1', name: 'Klasse C' }]}
          workflow={workflow}
          counts={{ pending: 2, accepted: 5 }}
          total={7}
          items={entries}
          visibleItems={entries}
          warnings={[]}
          warningsStatus="ready"
          warningsRetry={vi.fn()}
          warningFilter={{
            value: 'all',
            onChange: vi.fn(),
            disabled: false,
            count: 0,
          }}
          canWrite={permissions.includes('entry:write')}
          selected={null}
          selectedIds={selection.ids}
          setSelection={setSelection}
          openEntry={async (id) => void onOpen(id)}
          openDetail={async (id) => void onOpen(id)}
          onChangeStatus={async (item, status) =>
            void onChangeStatus(item, status)
          }
          eligibleSelectedItems={entries.filter((item) =>
            selection.ids.has(item.id),
          )}
          busy={false}
          clearSelection={() =>
            setSelection({ eventId: 'event', ids: new Set() })
          }
          bulkAccept={async () => void bulkAccept()}
          page={1}
          totalPages={1}
          setPage={vi.fn()}
        />
      </SessionPermissions.Provider>
    </RuntimeCapabilities.Provider>
  );
}
function mount(props: Parameters<typeof Harness>[0] = {}) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness {...props} />));
}
const byName = (name: string | RegExp, scope: ParentNode = document) =>
  [
    ...scope.querySelectorAll<HTMLElement>(
      'button, summary, [role="menuitem"], [role="checkbox"], [role="radio"]',
    ),
  ].find((item) => {
    const label = item.getAttribute('aria-label') ?? item.textContent ?? '';
    return typeof name === 'string' ? label.trim() === name : name.test(label);
  })!;
const click = (item: HTMLElement) => act(() => item.click());

it('shows compact rows without checkboxes, thumbnails or "x von 4" counters', () => {
  mount();
  const rows = host.querySelectorAll('.nb-mrow');
  expect(rows).toHaveLength(2);
  expect(
    host.querySelector('input[type="checkbox"], [role="checkbox"]'),
  ).toBeNull();
  expect(host.querySelector('img, .nb-app-thumb')).toBeNull();
  expect(host.textContent).not.toMatch(/\d von 4/);
  const first = rows[0]!;
  expect(first.textContent).toContain('47');
  expect(first.textContent).toContain('Tom Probe');
  expect(first.textContent).toContain('Klasse C');
  expect(
    [...first.querySelectorAll('[role="img"]')].map((item) =>
      item.getAttribute('aria-label'),
    ),
  ).toEqual(['Zahlung fehlt', 'Unterlagen fehlen']);
  expect(
    [...rows[1]!.querySelectorAll('[role="img"]')].map((item) =>
      item.getAttribute('aria-label'),
    ),
  ).toContain('Haftverzicht fehlt');
});

it('opens the detail on tap', () => {
  const onOpen = vi.fn();
  mount({ onOpen });
  click(host.querySelector<HTMLElement>('.nb-mrow-main')!);
  expect(onOpen).toHaveBeenCalledWith('1');
});

it('selects through "Auswählen" in the menu, with a bar for the bulk actions', () => {
  const bulkAccept = vi.fn();
  mount({ bulkAccept });
  expect(
    host.querySelector('[role="region"][aria-label="Massenaktionen"]'),
  ).toBeNull();
  const menu = byName('Aktionen für die Liste');
  click(menu);
  click(byName('Auswählen', host.querySelector('details[open]')!));
  const bar = host.querySelector(
    '[role="region"][aria-label="Massenaktionen"]',
  )!;
  expect(bar.textContent).toContain('0 von 7 ausgewählt');
  const boxes = host.querySelectorAll('[role="checkbox"]');
  expect(boxes).toHaveLength(2);
  click(boxes[0] as HTMLElement);
  expect(bar.textContent).toContain('1 von 7 ausgewählt');
  expect(boxes[0]!.getAttribute('aria-checked')).toBe('true');
  click(byName(/^Alle$/, bar as ParentNode));
  expect(bar.textContent).toContain('2 von 7 ausgewählt');
  click(byName(/Zulassen/, bar as ParentNode));
  expect(bulkAccept).toHaveBeenCalledTimes(1);
  click(byName('Fertig', bar as ParentNode));
  expect(
    host.querySelector('[role="region"][aria-label="Massenaktionen"]'),
  ).toBeNull();
  expect(host.querySelector('[role="checkbox"]')).toBeNull();
});

it('starts selecting through the row menu, not only by long press', () => {
  mount();
  click(byName('Weitere Aktionen für Tom Probe'));
  click(byName('Auswählen', host.querySelector('.nb-mrow details[open]')!));
  expect(
    host.querySelector('[role="region"][aria-label="Massenaktionen"]')!
      .textContent,
  ).toContain('1 von 7');
  expect(
    host.querySelectorAll('[role="checkbox"][aria-checked="true"]'),
  ).toHaveLength(1);
});

it('hides bulk admission without write permission but keeps selection for printing', () => {
  mount({ permissions: ['entry:print'] });
  click(byName('Aktionen für die Liste'));
  click(byName('Auswählen', host.querySelector('details[open]')!));
  const bar = host.querySelector(
    '[role="region"][aria-label="Massenaktionen"]',
  )!;
  expect(byName(/Zulassen/, bar as ParentNode)).toBeUndefined();
  expect(byName('Drucken', bar as ParentNode)).toBeTruthy();
});

it('replaces the status tabs by a sheet that filters the list', () => {
  const onQuery = vi.fn();
  mount({ onQuery });
  expect(host.querySelector('[role="tablist"]')).toBeNull();
  click(byName(/^Status: Alle/));
  const sheet = document.querySelector('dialog')!;
  expect(sheet.getAttribute('aria-labelledby')).toBeTruthy();
  expect(sheet.textContent).toContain('Zugelassen');
  expect(sheet.textContent).toContain('5');
  click(byName(/Zugelassen/, sheet));
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ acceptanceStatus: 'accepted' }),
  );
  expect(document.querySelector('dialog')).toBeNull();
  expect(byName(/^Status: Zugelassen/)).toBeTruthy();
});

it('holds filters and sorting in one sheet and shows removable chips', () => {
  const onQuery = vi.fn();
  mount({ onQuery });
  click(byName('Filter und Sortierung'));
  const sheet = document.querySelector('dialog')!;
  const klass = sheet.querySelector<HTMLSelectElement>('select')!;
  expect(
    [...sheet.querySelectorAll('label > span')].map((item) => item.textContent),
  ).toEqual(
    expect.arrayContaining(['Klasse', 'Zahlung', 'Haftverzicht', 'Sortierung']),
  );
  act(() => {
    klass.value = 'c1';
    klass.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ classId: 'c1' }),
  );
  click(byName(/Nennungen anzeigen/, sheet));
  expect(document.querySelector('dialog')).toBeNull();
  expect(byName('Filter und Sortierung (1 aktiv)')).toBeTruthy();
  click(byName('Klassenfilter entfernen'));
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ classId: '' }),
  );
});

it('offers print and print settings in the "…" menu instead of buttons above the list', () => {
  mount({ permissions: ['entry:print', 'event:write'] });
  const buttons = [
    ...host.querySelectorAll('button:not([role="menuitem"])'),
  ].map((item) => item.textContent);
  expect(buttons).not.toContain('Drucken');
  expect(buttons).not.toContain('Druckeinstellungen');
  click(byName('Aktionen für die Liste'));
  const menu = host.querySelector('details[open]')!;
  const labels = [...menu.querySelectorAll('[role="menuitem"]')].map(
    (item) => item.textContent,
  );
  expect(labels).toEqual(['Auswählen', 'Drucken', 'Druckeinstellungen']);
});

it('types start numbers with the number pad into the search', () => {
  const onQuery = vi.fn();
  mount({ onQuery });
  click(byName('Ziffernblock für Startnummern'));
  click(byName('4'));
  click(byName('7'));
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: '47' }),
  );
  expect(
    host.querySelector<HTMLInputElement>('input[type="search"]')!.value,
  ).toBe('47');
});

it('changes the status of a row from a sheet reached through its menu', async () => {
  request.mockResolvedValue({ ok: true, json: async () => entries[0] });
  const onChangeStatus = vi.fn();
  mount({ onChangeStatus });
  await act(async () => byName('Weitere Aktionen für Tom Probe').click());
  click(byName(/^Status ändern/));
  const sheet = document.querySelector('dialog')!;
  expect(sheet.textContent).toContain('Status ändern: Tom Probe');
  click(byName('Zugelassen', sheet));
  expect(onChangeStatus).toHaveBeenCalledWith(entries[0], 'accepted');
  expect(document.querySelector('dialog')).toBeNull();
});
