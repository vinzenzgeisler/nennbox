// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { AdminOverview } from './AdminOverview.js';
import { overviewApi } from './overviewApi.js';
import { overviewFixture } from './overviewFixture.js';

vi.mock('./overviewApi.js', () => ({ overviewApi: { load: vi.fn() } }));
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const onOpenEntries = vi.fn();
const onTotalChange = vi.fn();
const overview = {
  ...overviewFixture({
    statuses: { accepted: 4 },
    classes: [
      {
        classId: 'tour',
        name: 'Tour',
        occupied: 4,
        capacity: 10,
        waitlisted: 0,
        revenueCents: 0,
      },
    ],
  }),
  workflowStatuses: [],
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState({ shell: 'keep' }, '', '/app?eventId=event');
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  });
  vi.mocked(overviewApi.load).mockResolvedValue(overview);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
async function mount() {
  await act(async () =>
    root.render(
      <AdminOverview
        eventId="event"
        onOpenEntries={onOpenEntries}
        onTotalChange={onTotalChange}
      />,
    ),
  );
}
function button(label: string) {
  return [...host.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(label),
  )!;
}
async function traverse(action: () => void) {
  await act(async () => {
    const popped = new Promise<void>((resolve) =>
      window.addEventListener('popstate', () => resolve(), { once: true }),
    );
    action();
    await popped;
  });
}
it('offers one compact analysis destination with the existing figures and class actions', async () => {
  await mount();
  expect(host.textContent).not.toContain('KlassenbelegungTour');
  expect(host.querySelector('.nb-mgroup .nb-mrow-main')).toBeTruthy();
  act(() => button('Auswertung').click());
  expect(host.querySelector('h2')?.textContent).toBe('Auswertung');
  expect(host.textContent).toContain('Klassenbelegung');
  expect(host.textContent).toContain('Wie läuft es?');
  expect(host.textContent).toContain('4 / 10');
  expect(window.history.state.shell).toBe('keep');
  expect(window.location.search).toContain('eventId=event');
  act(() =>
    host
      .querySelector<HTMLButtonElement>(
        '[aria-label="Tour: Nennungen öffnen"]',
      )!
      .click(),
  );
  expect(onOpenEntries).toHaveBeenLastCalledWith({ classId: 'tour' });
  act(() => button('4').click());
  expect(onOpenEntries).toHaveBeenLastCalledWith({});
  expect(onTotalChange).toHaveBeenCalledWith(4);
  await traverse(() => button('Zurück zur Übersicht').click());
  expect(host.querySelector('h2')).toBeNull();
  await traverse(() => window.history.forward());
  expect(host.querySelector('h2')?.textContent).toBe('Auswertung');
  await traverse(() => window.history.back());
  expect(host.querySelector('h2')).toBeNull();
});
it('keeps desktop figures directly visible without an analysis row', async () => {
  vi.mocked(window.matchMedia).mockReturnValue({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  } as unknown as MediaQueryList);
  await mount();
  expect(host.textContent).toContain('Klassenbelegung');
  expect(host.textContent).toContain('Wie läuft es?');
  expect(host.textContent).not.toContain('Auswertung');
});
it('handles directly loaded analysis and empty classes without leaving the app on Back', async () => {
  window.history.replaceState(
    { shell: 'keep' },
    '',
    '/app?eventId=event&overviewAnalysis=event',
  );
  vi.mocked(overviewApi.load).mockResolvedValue({
    ...overviewFixture(),
    workflowStatuses: [],
  });
  await mount();
  expect(host.textContent).toContain('noch keine Klassen angelegt');
  const back = vi.spyOn(window.history, 'back');
  act(() => button('Zurück zur Übersicht').click());
  expect(back).not.toHaveBeenCalled();
  expect(window.location.search).toBe('?eventId=event');
  expect(window.history.state.shell).toBe('keep');
  back.mockRestore();
});
it('does not restore another event’s analysis', async () => {
  window.history.replaceState(null, '', '/app?overviewAnalysis=other');
  await mount();
  expect(host.querySelector('h2')).toBeNull();
});

it('uses the shell title and Back control without a duplicate local header', async () => {
  const setPage = vi.fn();
  await act(async () =>
    root.render(
      <MobileShellContext.Provider
        value={{
          headerSlot: null,
          navigate: vi.fn(),
          setSearch: vi.fn(),
          setPage,
        }}
      >
        <AdminOverview
          eventId="event"
          onOpenEntries={onOpenEntries}
          onTotalChange={onTotalChange}
        />
      </MobileShellContext.Provider>,
    ),
  );
  act(() => button('Auswertung').click());
  expect(setPage).toHaveBeenLastCalledWith({
    title: 'Auswertung',
    onBack: expect.any(Function),
  });
  expect(host.querySelector('button')?.textContent).not.toContain('Zurück');
  const page = setPage.mock.lastCall![0];
  await traverse(page.onBack);
  expect(setPage).toHaveBeenLastCalledWith(null);
  expect(host.querySelector('.nb-mrow-main')?.textContent).toContain(
    'Auswertung',
  );
});
