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

function rowSwipe(x: number) {
  const target = host.querySelector('.nb-mrow-main')!;
  for (const [type, clientX] of [
    ['pointerdown', 0],
    ['pointermove', x],
    ['pointerup', x],
  ] as const) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      pointerType: 'touch',
      pointerId: 1,
      clientX,
      clientY: 0,
    });
    act(() => target.dispatchEvent(event));
  }
}
it('reveals Zulassen by swipe but changes status only after explicit confirmation', () => {
  const onChangeStatus = vi.fn();
  mount({ onChangeStatus });
  rowSwipe(90);
  const action = host.querySelector<HTMLButtonElement>(
    '.nb-mrow-swipe-action',
  )!;
  expect(action.textContent).toBe('Zulassen');
  expect(onChangeStatus).not.toHaveBeenCalled();
  act(() => action.click());
  expect(onChangeStatus).not.toHaveBeenCalled();
  const dialog = document.querySelector('[role="dialog"], dialog')!;
  const confirm = [...dialog.querySelectorAll('button')].find(
    (item) => item.textContent === 'Zulassen',
  )!;
  act(() => confirm.click());
  expect(onChangeStatus).toHaveBeenCalledWith(
    expect.objectContaining({ id: '1' }),
    'accepted',
  );
});
it('does not offer right-swipe acceptance without write permission', () => {
  mount({ permissions: [] });
  rowSwipe(90);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});
it('offers More on left swipe and opens the compact existing action sheet', async () => {
  mount();
  rowSwipe(-90);
  const action = host.querySelector<HTMLButtonElement>(
    '.nb-mrow-swipe-action',
  )!;
  expect(action.textContent).toBe('Mehr');
  act(() => action.click());
  expect(document.querySelector('dialog')?.textContent).toContain('Auswählen');
  await act(async () => {});
});
it('has no per-row More button and supports action-sheet arrow navigation', async () => {
  const onChangeStatus = vi.fn();
  mount({ onChangeStatus });
  expect(host.querySelector('.nb-mrow-more')).toBeNull();
  rowSwipe(-90);
  act(() =>
    host.querySelector<HTMLButtonElement>('.nb-mrow-swipe-action')!.click(),
  );
  const menu = document.querySelector<HTMLElement>('.nb-mrow-compact-menu')!;
  const accept = [
    ...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ].find((item) => item.textContent === 'Zulassen')!;
  act(() =>
    menu.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
    ),
  );
  expect(document.activeElement).toBe(accept);
  act(() => accept.click());
  expect(onChangeStatus).not.toHaveBeenCalled();
  expect(document.querySelector('dialog')?.textContent).toContain(
    'Nennung zulassen?',
  );
  await act(async () => {});
});
