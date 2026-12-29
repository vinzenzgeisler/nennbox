// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAdminRouting } from './useAdminRouting.js';
import { adminFetch } from '../../auth.js';
import { navigateAdmin } from './adminRoute.js';
import { popEntrySearch } from '../entries/entrySearchHistory.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
vi.mock('@nennbox/contracts', () => ({
  EntryResponse: { parse: (value: unknown) => value },
}));
const events = [
  {
    id: 'one',
    slug: 'first',
    name: 'First',
    status: 'open' as const,
    registrationClosesAt: null,
  },
  {
    id: 'two',
    slug: 'second',
    name: 'Second',
    status: 'open' as const,
    registrationClosesAt: null,
  },
];
const changeEvent = vi.fn();
const selected = vi.fn();
const detail = vi.fn();
const preview = vi.fn();
let api: ReturnType<typeof useAdminRouting>;
let root: ReturnType<typeof createRoot>;
function Harness() {
  const state = useAdminRouting({
    events,
    loaded: true,
    selectedEvent: 'one',
    changeEvent,
    selectedEntry: null,
    setSelectedEntry: selected,
    setDetailOpen: detail,
    setPreviewOpen: preview,
  });
  useEffect(() => {
    api = state;
  });
  return state.error;
}
async function mount(path: string) {
  history.replaceState(null, '', path);
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Harness />));
}
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
it('keeps the active tab when the same detail receives updated data', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({ id: 'entry-id', eventId: 'one' }),
  );
  await mount('/app/events/first/entries/entry-id?tab=documents');
  act(() => api.open({ id: 'entry-id', eventId: 'one' } as never));
  expect(location.search).toBe('?tab=documents');
});
it('drops transient search history ownership on navigation', async () => {
  await mount('/app/events/first/entries');
  history.replaceState(
    { nbEntrySearch: 'search', nbEntryList: '/app/events/first/entries' },
    '',
  );
  act(() => navigateAdmin('/app/events/first/payments'));
  expect(history.state.nbEntrySearch).toBeUndefined();
  expect(history.state.nbEntryList).toBe('/app/events/first/entries');
});
afterEach(() => {
  act(() => root?.unmount());
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
for (const status of [403, 404])
  it('shows a quiet ' + status + ' without opening the record', async () => {
    vi.mocked(adminFetch).mockResolvedValue(new Response(null, { status }));
    await mount('/app/events/first/entries/entry-id');
    expect(api.error).toBe(String(status));
    expect(selected).not.toHaveBeenCalled();
    expect(detail).not.toHaveBeenCalledWith(true);
  });
it('does not disclose an accessible record under the wrong event slug', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({ id: 'entry-id', eventId: 'two' }),
  );
  await mount('/app/events/first/entries/entry-id');
  expect(api.error).toBe('404');
  expect(selected).not.toHaveBeenCalled();
});
it('switches only to a known member event before fetching a deep-linked record', async () => {
  await mount('/app/events/second/entries/entry-id');
  expect(changeEvent).toHaveBeenCalledWith('two', true);
  expect(adminFetch).not.toHaveBeenCalled();
});
it('finishes an already pending search traversal before opening another area', async () => {
  await mount('/app/events/first/entries');
  const back = vi.spyOn(history, 'back').mockImplementation(() => {});
  try {
    act(() => {
      popEntrySearch(location.href);
      navigateAdmin('/app/events/first/payments');
    });
    await act(async () => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(location.pathname).toBe('/app/events/first/payments');
  } finally {
    back.mockRestore();
  }
});
it('rejects unknown events without reading an entry', async () => {
  await mount('/app/events/foreign/entries/entry-id');
  expect(api.error).toBe('404');
  expect(adminFetch).not.toHaveBeenCalled();
  expect(changeEvent).not.toHaveBeenCalled();
});
