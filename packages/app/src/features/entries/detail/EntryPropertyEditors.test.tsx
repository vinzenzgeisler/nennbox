// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, afterAll, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import {
  EntryNumberEditor,
  EntryAmountEditor,
  parseInlineAmount,
} from './EntryPropertyEditors.js';
import { adminFetch } from '../../../auth.js';
vi.mock('../../../auth.js', () => ({ adminFetch: vi.fn() }));
vi.mock('@nennbox/contracts', () => ({
  EntryResponse: { parse: (value: unknown) => value },
}));
beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.resetAllMocks();
});
const entry = {
  id: 'one',
  eventId: 'event',
  availableActions: ['start_number'],
  requestedStartNumber: '42',
  assignedStartNumber: '77',
  startNumberStatus: 'assigned',
} as Entry;
function mount(selected = entry) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const updated = vi.fn();
  act(() =>
    root!.render(
      <EntryNumberEditor
        entry={selected}
        onUpdated={updated}
        performAdminAction={vi.fn()}
        busy={false}
      />,
    ),
  );
  act(() => host.querySelector('button')!.click());
  return updated;
}
it('initializes from the assignment, not the wish, and uses the authoritative read after saving', async () => {
  const updated = mount();
  expect(host.querySelector('input')?.value).toBe('77');
  vi.mocked(adminFetch)
    .mockResolvedValueOnce(new Response('{"ok":true}'))
    .mockResolvedValueOnce(new Response(JSON.stringify(entry)));
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button[type=submit]')!.click(),
  );
  expect(adminFetch).toHaveBeenNthCalledWith(
    1,
    '/admin/events/event/entries/one/start-number',
    expect.objectContaining({ method: 'PUT', body: '{"startNumber":"77"}' }),
  );
  expect(adminFetch).toHaveBeenNthCalledWith(2, '/admin/entries/one');
  expect(updated).toHaveBeenCalledWith(entry);
  expect(updated.mock.calls[0]![0].requestedStartNumber).toBe('42');
});
it('does not prefill an unconfirmed wish as an assignment', () => {
  mount({
    ...entry,
    assignedStartNumber: null,
    startNumberStatus: 'requested',
  });
  expect(host.querySelector('input')?.value).toBe('');
});
it('reports a successful write with failed refresh without fabricating local allocation', async () => {
  const updated = mount();
  vi.mocked(adminFetch)
    .mockResolvedValueOnce(new Response('{"ok":true}'))
    .mockRejectedValueOnce(new Error('network'));
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button[type=submit]')!.click(),
  );
  expect(updated).not.toHaveBeenCalled();
  expect(host.textContent).toContain(
    'Startnummer gespeichert. Bitte lade die Nennung neu.',
  );
  expect(host.textContent).not.toContain('Nummer belegt');
});

function change(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function mountAmount(actions = ['adjust_amount']) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const save = vi.fn(async () => ({ ok: true as const }));
  act(() =>
    root!.render(
      <EntryAmountEditor
        entry={
          {
            ...entry,
            availableActions: actions,
            revision: 3,
            priceSnapshot: { totalCents: 2500, currency: 'EUR' },
            adminDetails: { invoice: { paidAt: '2026-01-01' } },
          } as Entry
        }
        busy={false}
        onUpdated={vi.fn()}
        performAdminAction={save}
      />,
    ),
  );
  return save;
}
it('requires a reason only once the amount changes, shows differences and uses the versioned action', async () => {
  const save = mountAmount();
  act(() => host.querySelector('button')!.click());
  expect(host.querySelectorAll('input')).toHaveLength(1);
  change(host.querySelector('input')!, '30,00');
  expect(host.querySelectorAll('input')).toHaveLength(2);
  expect(host.textContent).toContain('Differenz:');
  expect(host.textContent).toContain('nichts automatisch');
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(save).not.toHaveBeenCalled();
  expect(host.querySelector('[role=alert]')!.textContent).toContain('Grund');
  change(host.querySelectorAll('input')[1]!, 'Kulanz');
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(save).toHaveBeenCalledWith({
    kind: 'adjust_amount',
    amountCents: 3000,
    reason: 'Kulanz',
    expectedVersion: 3,
  });
  expect(host.querySelector('input')).toBeNull();
});
it('rejects negative amounts and catches rejected action promises at the field', async () => {
  const save = mountAmount();
  act(() => host.querySelector('button')!.click());
  change(host.querySelector('input')!, '-1');
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(host.querySelector('[role=alert]')!.textContent).toContain(
    'nichtnegativen',
  );
  expect(save).not.toHaveBeenCalled();
  change(host.querySelector('input')!, '0');
  change(host.querySelectorAll('input')[1]!, 'Kulanz');
  save.mockRejectedValueOnce(new Error('offline'));
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(host.querySelector('[role=alert]')!.textContent).toContain(
    'Keine Verbindung',
  );
  expect(host.querySelector('input')!.value).toBe('0');
});
it('does not render a fee editor without the advertised capability', () => {
  mountAmount([]);
  expect(host.querySelector('button')).toBeNull();
  expect(host.textContent).toContain('25,00');
});
it('parses only safe nonnegative monetary amounts', () => {
  for (const value of ['-1', 'NaN', '1.001', '1e3', '', '999999999999999999'])
    expect(parseInlineAmount(value)).toBeNull();
  expect(parseInlineAmount('0')).toBe(0);
  expect(parseInlineAmount('12,34')).toBe(1234);
});
it('clears only the assignment and leaves the wish intact', async () => {
  mount();
  change(host.querySelector('input')!, '');
  vi.mocked(adminFetch)
    .mockResolvedValueOnce(new Response('{}'))
    .mockResolvedValueOnce(new Response(JSON.stringify(entry)));
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button[type=submit]')!.click(),
  );
  expect(adminFetch).toHaveBeenNthCalledWith(
    1,
    '/admin/events/event/entries/one/start-number',
    expect.objectContaining({ body: '{"startNumber":null}' }),
  );
});
it('keeps number conflicts and network errors associated with the field', async () => {
  mount();
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response('{}', { status: 409 }),
  );
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button[type=submit]')!.click(),
  );
  const input = host.querySelector('input')!;
  expect(input.getAttribute('aria-describedby')).toBe(
    host.querySelector('[role=alert]')!.id,
  );
  expect(host.textContent).toContain('Nummer belegt');
  vi.mocked(adminFetch).mockRejectedValueOnce(new Error('offline'));
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button[type=submit]')!.click(),
  );
  expect(host.textContent).toContain('Keine Verbindung');
});
