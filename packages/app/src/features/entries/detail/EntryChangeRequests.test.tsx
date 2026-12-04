// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../../shell/SessionPermissions.js';
import { EntryChangeRequests } from './EntryChangeRequests.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../../auth.js', () => ({ adminFetch: request }));
const pending = {
  id: '00000000-0000-4000-8000-000000000001',
  entryId: '00000000-0000-4000-8000-000000000002',
  eventId: '00000000-0000-4000-8000-000000000003',
  fieldKey: 'year',
  oldValue: 1960,
  newValue: 1961,
  status: 'pending',
  requestedAt: '2026-12-01T10:00:00Z',
  decidedAt: null,
  decidedBy: null,
  decisionReason: null,
  effect: 'class',
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const updated = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  request.mockImplementation(() =>
    Promise.resolve(Response.json({ items: [pending] })),
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  request.mockReset();
  updated.mockReset();
  vi.unstubAllGlobals();
});
const mount = (
  permissions = ['entry:read', 'entry:write'],
  id = pending.entryId,
) =>
  act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <EntryChangeRequests
          entry={{ id } as Entry}
          busy={false}
          onUpdated={updated}
        />
      </SessionPermissions.Provider>,
    ),
  );
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  )!;
const setReason = async (value: string) =>
  act(async () => {
    const input = host.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('does not fetch without read permission and never offers decisions to a reader', async () => {
  await mount([]);
  expect(request).not.toHaveBeenCalled();
  await mount(['entry:read']);
  expect(host.textContent).toContain('1960');
  expect(host.textContent).toContain('1961');
  expect(host.textContent).toContain('Klassenzuordnung');
  expect(host.textContent).toContain('nicht entscheiden');
  expect(host.textContent).not.toContain('Änderung übernehmen');
  expect(host.textContent).not.toContain('Ablehnen');
});

it('requires a rejection reason and submits only the selected request', async () => {
  await mount();
  await act(async () => button('Ablehnen').click());
  const confirm = button('Änderung ablehnen');
  expect(confirm.disabled).toBe(true);
  expect(host.querySelector('textarea')?.maxLength).toBe(500);
  await setReason('   ');
  expect(confirm.disabled).toBe(true);
  await setReason('Baujahr laut Wagenpass unverändert');
  request.mockImplementation((path: string) =>
    Promise.resolve(
      path.endsWith('/decision')
        ? Response.json({ error: 'already_decided' }, { status: 409 })
        : Response.json({ items: [pending] }),
    ),
  );
  await act(async () => confirm.click());
  expect(request).toHaveBeenCalledWith(
    `/admin/entry-changes/${pending.id}/decision`,
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        decision: 'reject',
        reason: 'Baujahr laut Wagenpass unverändert',
      }),
    }),
  );
  expect(host.textContent).toContain('inzwischen entschieden');
  expect(updated).not.toHaveBeenCalled();
});

it('does not repeat a saved acceptance when refreshing the entry fails', async () => {
  await mount();
  request.mockImplementation((path: string) =>
    Promise.resolve(
      path.endsWith('/decision')
        ? Response.json({ change: { ...pending, status: 'accepted' } })
        : path.endsWith('/changes')
          ? Response.json({ items: [] })
          : Response.json({ error: 'Unavailable' }, { status: 503 }),
    ),
  );
  await act(async () => button('Änderung übernehmen').click());
  expect(host.textContent).toContain('Entscheidung wurde gespeichert');
  expect(host.textContent).not.toContain('Änderung übernehmen');
  expect(
    request.mock.calls.filter(([path]) => String(path).endsWith('/decision')),
  ).toHaveLength(1);
});

it('ignores a late decision after switching entries', async () => {
  await mount();
  let resolve!: (response: Response) => void;
  request.mockImplementation((path: string) =>
    path.endsWith('/decision')
      ? new Promise<Response>((done) => {
          resolve = done;
        })
      : Promise.resolve(Response.json({ items: [] })),
  );
  await act(async () => button('Änderung übernehmen').click());
  await mount(
    ['entry:read', 'entry:write'],
    '00000000-0000-4000-8000-000000000004',
  );
  await act(async () => resolve(Response.json({ change: pending })));
  expect(updated).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain('Änderung übernommen');
});
