// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventLifecycle } from './EventLifecycle.js';
import { adminFetch } from '../../auth.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const event = {
  id: '20000000-0000-4000-8000-000000000001',
  organizationId: '10000000-0000-4000-8000-000000000001',
  name: 'Rallye',
  slug: 'rallye',
  startsOn: '2027-01-01',
  endsOn: '2027-01-02',
  status: 'closed',
};

it('closes manually using the existing endpoint and propagates the saved status', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockResolvedValue(new Response(JSON.stringify(event)));
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn();
  await act(async () =>
    root.render(
      <EventLifecycle
        eventId={event.id}
        status="open"
        disabled={false}
        onChanged={changed}
      />,
    ),
  );
  await act(async () => host.querySelector('button')!.click());
  expect(host.querySelector('.nb-app-section-card h2')?.textContent).toBe(
    'Lebenszyklus',
  );
  expect(host.querySelector('.nb-app-value-row')?.textContent).toContain(
    'Veranstaltungsstatus',
  );
  expect(adminFetch).toHaveBeenCalledWith(
    `/admin/events/${event.id}/transitions`,
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ status: 'closed' }),
    }),
  );
  expect(changed).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'closed' }),
  );
  act(() => root.unmount());
});
it('shows lifecycle conflicts and does not claim completion; completed events have no reopen control', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockResolvedValue(
    new Response(
      JSON.stringify({ error: 'Veranstaltung wurde gleichzeitig geändert.' }),
      { status: 409 },
    ),
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn();
  await act(async () =>
    root.render(
      <EventLifecycle
        eventId={event.id}
        status="closed"
        disabled={false}
        onChanged={changed}
      />,
    ),
  );
  await act(async () => host.querySelector('button')!.click());
  expect(adminFetch).not.toHaveBeenCalled();
  await act(async () =>
    host
      .querySelector('dialog footer button:last-child')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true })),
  );
  expect(host.textContent).toContain('gleichzeitig geändert');
  expect(changed).not.toHaveBeenCalled();
  await act(async () =>
    root.render(
      <EventLifecycle
        eventId={event.id}
        status="completed"
        disabled={false}
        onChanged={changed}
      />,
    ),
  );
  expect(host.textContent).not.toContain('wieder öffnen');
  expect(host.textContent).toContain('Veranstaltung archivieren');
  act(() => root.unmount());
});

it('requires explicit final confirmation, supports cancel, and prevents duplicate completion writes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let finish!: (response: Response) => void;
  vi.mocked(adminFetch).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn();
  await act(async () =>
    root.render(
      <EventLifecycle
        eventId={event.id}
        status="closed"
        disabled={false}
        onChanged={changed}
      />,
    ),
  );
  await act(async () => host.querySelector('button')!.click());
  expect(adminFetch).not.toHaveBeenCalled();
  expect(host.querySelector('dialog[open]')?.textContent).toContain(
    'nicht wieder geöffnet',
  );
  await act(async () =>
    host.querySelector<HTMLButtonElement>('dialog footer button')!.click(),
  );
  expect(host.querySelector('dialog')).toBeNull();
  expect(adminFetch).not.toHaveBeenCalled();
  await act(async () => host.querySelector('button')!.click());
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>('dialog footer button:last-child')!
      .click(),
  );
  expect(adminFetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(adminFetch).mock.calls[0]?.[1]?.body).toBe(
    JSON.stringify({ status: 'completed' }),
  );
  expect(
    host.querySelector<HTMLButtonElement>('dialog footer button:last-child')!
      .disabled,
  ).toBe(true);
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>('dialog footer button:last-child')!
      .click(),
  );
  expect(adminFetch).toHaveBeenCalledTimes(1);
  await act(async () =>
    finish(new Response(JSON.stringify({ ...event, status: 'completed' }))),
  );
  expect(changed).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'completed' }),
  );
  expect(host.querySelector('dialog')).toBeNull();
  act(() => root.unmount());
});
