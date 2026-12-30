// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../../shell/SessionPermissions.js';
import { EntryDuplicateCompare } from './EntryDuplicateCompare.js';
const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  pair: [
    {
      id: 'a',
      eventId: 'event',
      acceptanceStatus: 'pending',
      createdAt: '2026-01-01',
      waiverReceived: false,
      adminDetails: {
        driver: { name: 'Anna', email: 'a@example.org' },
        vehicle: { make: 'NSU', model: 'TT' },
        eventClass: { name: 'Touring', code: 'T' },
      },
    },
    {
      id: 'b',
      eventId: 'event',
      acceptanceStatus: 'pending',
      createdAt: '2026-01-02',
      waiverReceived: true,
      adminDetails: {
        driver: { name: 'Anna', email: 'a@example.org' },
        vehicle: { make: 'BMW', model: '2002' },
        eventClass: { name: 'Touring', code: 'T' },
      },
    },
  ],
}));
vi.mock('../../remote/apiRequest.js', () => ({ apiRequest: mocks.request }));
vi.mock('../../remote/useRemoteResource.js', () => ({
  useRemoteResource: () => ({
    state: {
      status: 'ready',
      data: { entries: mocks.pair, messageCounts: { a: 2, b: 3 } },
    },
    reload: vi.fn(),
  }),
}));
vi.mock('../../signin/signin-copy.js', () => ({
  detectAuthLocale: () => 'de',
}));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const close = vi.fn(),
  updated = vi.fn(),
  cancel = vi.fn(),
  open = vi.fn(async () => {});
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.request.mockResolvedValue(mocks.pair[0]);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function mount(
  permissions = ['entry:read', 'entry:inspect'],
  onCancel: (() => void) | null = cancel,
) {
  act(() =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <EntryDuplicateCompare
          entry={mocks.pair[0] as unknown as Entry}
          otherId="b"
          onClose={close}
          onUpdated={updated}
          onOpen={open}
          onCancel={onCancel ?? undefined}
          busy={false}
        />
      </SessionPermissions.Provider>,
    ),
  );
}
const button = (text: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent === text,
  )!;
it('marks differing fields and shows each summary', () => {
  mount();
  expect(host.querySelectorAll('[data-different]').length).toBeGreaterThan(0);
  expect(host.textContent).toContain('Nachrichten: 2');
  expect(host.textContent).toContain('Nachrichten: 3');
});
it('saves one pair decision and refreshes the current entry', async () => {
  mount();
  await act(async () => button('Beide behalten (keine Doppelnennung)').click());
  expect(mocks.request.mock.calls[0]![0]).toBe(
    '/admin/events/event/duplicate-pairs/a/b/dismiss',
  );
  expect(updated).toHaveBeenCalledWith(mocks.pair[0], true);
  expect(close).toHaveBeenCalled();
});
it('only triggers the existing cancellation confirmation', () => {
  mount();
  act(() => button('Diese Nennung absagen').click());
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  expect(mocks.request).not.toHaveBeenCalled();
});
it('hides decisions without inspect and cancellation without a permitted workflow action', () => {
  mount(['entry:read'], null);
  expect(host.textContent).not.toContain(
    'Beide behalten (keine Doppelnennung)',
  );
  expect(host.textContent).not.toContain('Diese Nennung absagen');
});
it('keeps the dialog open on a failed decision', async () => {
  mocks.request.mockRejectedValue(new Error('offline'));
  mount();
  await act(async () => button('Beide behalten (keine Doppelnennung)').click());
  expect(
    host.querySelector('[role="alert"]')?.textContent ?? host.textContent,
  ).toContain('erneut versuchen');
  expect(close).not.toHaveBeenCalled();
});
