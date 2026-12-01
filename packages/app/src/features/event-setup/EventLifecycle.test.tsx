// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { EventLifecycle } from './EventLifecycle.js';
import { adminFetch } from '../../auth.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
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
  expect(host.querySelector('button')).toBeNull();
  act(() => root.unmount());
});
