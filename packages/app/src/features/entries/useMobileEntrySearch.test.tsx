// @vitest-environment jsdom
import { act, StrictMode, useEffect } from 'react';
import { useEntryFilters } from './useEntryFilters.js';
import { initialQuery } from './AdminEntriesModel.js';
import {
  isEntrySearchDismissal,
  rememberEntrySearchHref,
} from './entrySearchHistory.js';
import { AppButton, AppField } from '@nennbox/ui';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { useMobileEntrySearch } from './useMobileEntrySearch.js';
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let toggle: (() => void) | null;
const finish = vi.fn();
const navigate = vi.fn();
const value = {
  headerSlot: null,
  navigate,
  setSearch: (handler: (() => void) | null) => {
    toggle = handler;
  },
};
function Search() {
  const { searching, finish: done } = useMobileEntrySearch(finish);
  return (
    <>
      <AppButton className="nb-float-search" onClick={() => toggle?.()}>
        Suche
      </AppButton>
      <AppButton onClick={navigate}>Leiste</AppButton>
      {searching && (
        <div className="nb-number-search">
          <AppField aria-label="Suche" autoFocus />
          <AppButton onClick={done}>Fertig</AppButton>
        </div>
      )}
      <p>Außerhalb</p>
    </>
  );
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  history.replaceState(null, '', '/app?eventId=event');
  vi.spyOn(history, 'back').mockImplementation(() => {
    history.replaceState(null, '', '/app?eventId=event');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StrictMode>
        <MobileShellContext.Provider value={value}>
          <Search />
        </MobileShellContext.Provider>
      </StrictMode>,
    ),
  );
});
afterEach(async () => {
  history.replaceState(null, '');
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
async function open() {
  await act(async () =>
    host.querySelector<HTMLButtonElement>('.nb-float-search')!.click(),
  );
}
it('keeps focus inside search until an outside tap and executes the original bar action on the first click', async () => {
  await open();
  const input = host.querySelector('input')!;
  expect(document.activeElement).toBe(input);
  await act(async () => input.click());
  expect(host.querySelector('input')).not.toBeNull();
  await act(async () =>
    [...host.querySelectorAll('button')]
      .find((item) => item.textContent === 'Leiste')!
      .click(),
  );
  expect(host.querySelector('input')).toBeNull();
  expect(navigate).toHaveBeenCalledOnce();
  expect(document.activeElement).not.toBe(input);
});
it('pushes only one history entry under StrictMode and removes it on explicit finish', async () => {
  const push = vi.spyOn(history, 'pushState');
  await open();
  expect(push).toHaveBeenCalledTimes(1);
  await act(async () =>
    host.querySelector<HTMLButtonElement>('.nb-float-search')!.click(),
  );
  expect(host.querySelector('input')).toBeNull();
  expect(history.back).toHaveBeenCalledOnce();
});
it('closes on browser Back without changing the current query', async () => {
  await open();
  history.replaceState(history.state, '', '/app?eventId=event&search=Paul');
  // Mirror the filter URL writer; renders alone cannot safely track a native Back.
  rememberEntrySearchHref(location.href);
  // Re-render as the real list does after applying its debounced query.
  await act(async () =>
    root.render(
      <StrictMode>
        <MobileShellContext.Provider value={value}>
          <Search />
        </MobileShellContext.Provider>
      </StrictMode>,
    ),
  );
  await act(async () => {
    history.replaceState(null, '', '/app?eventId=event');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(host.querySelector('input')).toBeNull();
  expect(location.search).toContain('search=Paul');
  expect(history.back).not.toHaveBeenCalled();
});
it('closes on Escape or a swipe outside, without canceling the pointer event', async () => {
  await open();
  await act(async () =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
  );
  expect(host.querySelector('input')).toBeNull();
  await open();
  const target = host.querySelector('p')!;
  const event = (type: string, x: number) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { pointerId: 1, isPrimary: true, clientX: x, clientY: 0 });
    return e;
  };
  const move = event('pointermove', 60);
  await act(async () => {
    target.dispatchEvent(event('pointerdown', 0));
    target.dispatchEvent(move);
  });
  expect(host.querySelector('input')).toBeNull();
  expect(move.defaultPrevented).toBe(false);
});
it('preserves the query written by the parent filter effect after the search effect', async () => {
  let filters!: ReturnType<typeof useEntryFilters>;
  function FilteredSearch() {
    const current = useEntryFilters('event', {}, 0, navigate);
    useEffect(() => {
      filters = current;
    });
    return <Search />;
  }
  await act(async () =>
    root.render(
      <MobileShellContext.Provider value={value}>
        <FilteredSearch />
      </MobileShellContext.Provider>,
    ),
  );
  let ownedBeforeSearchListener = false;
  window.addEventListener(
    'popstate',
    (event) => {
      ownedBeforeSearchListener = isEntrySearchDismissal(event);
    },
    { capture: true, once: true },
  );
  await open();
  await act(async () => {
    const query = { ...initialQuery, search: 'Thomas' };
    filters.setDraft(query);
    filters.setApplied(query);
  });
  expect(location.search).toContain('search=Thomas');
  // Native traversal restores the URL before popstate; focus restoration may render meanwhile.
  history.replaceState(null, '', '/app?eventId=event');
  await act(async () =>
    root.render(
      <MobileShellContext.Provider value={value}>
        <FilteredSearch />
      </MobileShellContext.Provider>,
    ),
  );
  await act(async () => history.back());
  expect(ownedBeforeSearchListener).toBe(true);
  expect(host.querySelector('input')).toBeNull();
  expect(location.search).toContain('search=Thomas');
});

it('does not undo a new navigation started by the outside control', async () => {
  await open();
  navigate.mockImplementationOnce(() =>
    history.pushState({ destination: true }, '', '/app/tickets'),
  );
  await act(async () =>
    [...host.querySelectorAll('button')]
      .find((item) => item.textContent === 'Leiste')!
      .click(),
  );
  expect(location.pathname).toBe('/app/tickets');
  expect(history.back).not.toHaveBeenCalled();
});
