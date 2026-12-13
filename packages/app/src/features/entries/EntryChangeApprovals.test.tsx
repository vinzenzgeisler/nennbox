// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { EntryChangeApprovals } from './EntryChangeApprovals.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../auth.js', () => ({ adminFetch: request }));
const entry = {
  id: '00000000-0000-4000-8000-000000000002',
  adminDetails: { driver: { name: 'Anna Beispiel' } },
} as Entry;
const pending = {
  id: '00000000-0000-4000-8000-000000000001',
  entryId: entry.id,
  eventId: '00000000-0000-4000-8000-000000000003',
  fieldKey: 'model',
  oldValue: 'Alt',
  newValue: 'Neu',
  status: 'pending',
  requestedAt: '2026-12-01T10:00:00Z',
  decidedAt: null,
  decidedBy: null,
  decisionReason: null,
};
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  request.mockResolvedValue(Response.json({ items: [pending] }));
  // Each response body can be consumed only once.
  request.mockImplementation(() =>
    Promise.resolve(Response.json({ items: [pending] })),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
async function mount(
  permissions = ['entry:read', 'entry:write'],
  items = [entry],
  open = vi.fn(),
) {
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <EntryChangeApprovals items={items} busy={false} onOpen={open} />
      </SessionPermissions.Provider>,
    ),
  );
}
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  )!;
it('shows the old/new values and reuses the reason-required decision dialog', async () => {
  await mount();
  expect(host.textContent).toContain('Anna Beispiel');
  expect(host.textContent).toContain(
    'Bis zur Freigabe gelten die bisherigen Angaben',
  );
  expect(host.textContent).toContain('Alt');
  expect(host.textContent).toContain('Neu');
  await act(async () => button('Ablehnen').click());
  expect(button('Änderung ablehnen').disabled).toBe(true);
  expect(host.querySelector('textarea')?.maxLength).toBe(500);
});
it('offers no decisions to read-only office members and opens the entry', async () => {
  const open = vi.fn();
  await mount(['entry:read'], [entry], open);
  expect(host.textContent).not.toContain('Änderung übernehmen');
  expect(host.textContent).not.toContain('Ablehnen');
  await act(async () => button('Nennung öffnen').click());
  expect(open).toHaveBeenCalledWith(entry.id);
});
it('shows the empty queue and no per-entry requests', async () => {
  await mount(['entry:read'], []);
  expect(host.textContent).toContain('Keine Änderungswünsche');
  expect(request).not.toHaveBeenCalled();
});
it('handles entry navigation failures without losing the queue', async () => {
  await mount(
    ['entry:read'],
    [entry],
    vi.fn().mockRejectedValue(new Error('offline')),
  );
  await act(async () => button('Nennung öffnen').click());
  expect(
    host.querySelector('[role="alert"]')?.textContent ?? host.textContent,
  ).toContain('nicht geöffnet');
  expect(host.textContent).toContain('Alt');
});
