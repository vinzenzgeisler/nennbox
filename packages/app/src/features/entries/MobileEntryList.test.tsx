// @vitest-environment jsdom
import { act, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { RuntimeCapabilities } from '../shell/RuntimeCapabilities.js';
import { initialQuery, type EntryQuery } from './AdminEntriesModel.js';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { MobileEntryList } from './MobileEntryList.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('./AdminEntriesModel.js', async (original) => ({
  ...(await original<object>()),
  request,
}));

const shell = vi.hoisted(() => ({
  setSearch: vi.fn(),
  navigate: vi.fn(),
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
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const context = useMemo(() => ({ ...shell, headerSlot: slot }), [slot]);
  onQuery(draft);
  return (
    <RuntimeCapabilities.Provider value={['documents.print']}>
      <SessionPermissions.Provider value={permissions}>
        <MobileShellContext.Provider value={context}>
          <span className="nb-mheader-slot" ref={setSlot} />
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
        </MobileShellContext.Provider>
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
const type = (input: HTMLInputElement, text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('shows grouped rows with pill and "Fehlt: …" text, a leading photo slot, without checkboxes, counters or a menu per row', () => {
  mount();
  const rows = host.querySelectorAll('.nb-mrow');
  expect(rows).toHaveLength(2);
  expect(host.querySelector('ul.nb-mgroup')).not.toBeNull();
  expect(
    host.querySelector('input[type="checkbox"], [role="checkbox"]'),
  ).toBeNull();
  // #505: every row leads with a fixed photo slot (placeholder without photo).
  expect(host.querySelectorAll('.nb-mrow-photo')).toHaveLength(2);
  expect(host.textContent).not.toMatch(/\d von 4/);
  const first = rows[0]!;
  expect(first.textContent).toContain('47');
  expect(first.textContent).toContain('Tom Probe');
  expect(first.textContent).toContain('Klasse C');
  expect(first.querySelector('.nb-mrow-pill')!.textContent).toBe('Offen');
  expect(first.querySelector('.nb-mrow-missing')!.textContent).toBe(
    'Fehlt: Startgeld · Unterlagen',
  );
  expect(rows[1]!.querySelector('.nb-mrow-missing')!.textContent).toBe(
    'Fehlt: Startgeld · Unterlagen + 1',
  );
  expect(rows[1]!.querySelector('.nb-visually-hidden')!.textContent).toContain(
    'Haftverzicht fehlt',
  );
  expect(host.querySelector('.nb-mrow .nb-menu')).toBeNull();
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
  click(byName(/^Filter und Sortierung/));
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
  expect(
    host.querySelector('.nb-filter-chip.is-removable')!.textContent,
  ).toContain('Klasse: Klasse C');
  click(byName('Klassenfilter entfernen'));
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ classId: '' }),
  );
});

// #356 moves configuration to settings; printing itself remains in the list menu.
it('offers printing but no print configuration in the list menu', () => {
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
  expect(labels).toEqual(['Auswählen', 'Drucken']);
});

it('puts "Nachricht an die angezeigten Nennungen" in the list menu, never as a permanent button', () => {
  mount();
  expect(
    [...host.querySelectorAll('button:not([role="menuitem"])')].map(
      (item) => item.textContent,
    ),
  ).not.toContain('Nachricht schreiben');
  click(byName('Aktionen für die Liste'));
  click(
    byName(
      'Nachricht an die angezeigten Nennungen',
      host.querySelector('details[open]')!,
    ),
  );
  expect(shell.navigate).toHaveBeenCalledWith('messages');
});

it('offers "Zulassen" as the main action of the selection bar, next to "Nachricht" and "Drucken"', () => {
  mount();
  click(byName('Aktionen für die Liste'));
  click(byName('Auswählen', host.querySelector('details[open]')!));
  const actions = host.querySelector('.nb-select-actions')!;
  expect(
    [...actions.querySelectorAll('button')].map((item) =>
      item.textContent!.replace(/\s+/g, ' '),
    ),
  ).toEqual(['Nachricht', 'Drucken']);
  expect(
    byName('Nachricht', actions).classList.contains('nb-app-btn-primary'),
  ).toBe(true);
  click(host.querySelector<HTMLElement>('.nb-mrow-main')!);
  expect(byName('Zulassen (1)', actions)).toBeTruthy();
  expect(
    byName('Zulassen (1)', actions).classList.contains('nb-app-btn-primary'),
  ).toBe(true);
  click(byName('Nachricht', actions as ParentNode));
  expect(shell.navigate).toHaveBeenCalledWith('messages');
});

function openSearch() {
  const claimed = shell.setSearch.mock.calls
    .map(([open]) => open as (() => void) | null)
    .filter(Boolean)
    .at(-1)!;
  act(() => claimed());
}

// Owner decision 02.01. (#487): no "123" switch / number pad in the entry list;
// the search uses the system keyboard and start numbers are typed as text.
it('opens the search from the round button of the bar with the system keyboard (no number pad) and keeps the term as a chip', () => {
  const onQuery = vi.fn();
  mount({ onQuery });
  expect(host.querySelector('input[type="search"]')).toBeNull();
  openSearch();
  expect(document.activeElement).toBe(
    host.querySelector('input[type="search"]'),
  );
  const field = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  expect(field.getAttribute('inputmode')).not.toBe('none');
  expect(field.readOnly).toBe(false);
  expect(host.querySelector('.nb-number-search-mode')).toBeNull();
  expect(host.querySelector('.nb-number-search-pad')).toBeNull();
  expect(host.textContent).not.toContain('123');
  type(field, '47');
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: '47' }),
  );
  expect(
    host.querySelector<HTMLInputElement>('input[type="search"]')!.value,
  ).toBe('47');
  click(byName('Fertig', host.querySelector('.nb-number-search-bar')!));
  expect(host.querySelector('input[type="search"]')).toBeNull();
  click(byName('Suche entfernen'));
  expect(onQuery).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: '' }),
  );
});
