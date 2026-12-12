// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { usePaymentPage } from './usePaymentPage.js';
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('registers a compact subpage header and closes it on browser Back, but ignores sheet history', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const setPage = vi.fn();
  const back = vi.fn();
  function Page() {
    usePaymentPage(true, 'Offene Posten', back);
    return null;
  }
  act(() =>
    root.render(
      <MobileShellContext.Provider
        value={{
          headerSlot: null,
          setSearch: () => undefined,
          navigate: () => undefined,
          setPage,
        }}
      >
        <Page />
      </MobileShellContext.Provider>,
    ),
  );
  expect(setPage).toHaveBeenCalledWith({
    title: 'Offene Posten',
    onBack: expect.any(Function),
  });
  expect(history.state.nbPaymentPage).toBe('Offene Posten');
  act(() => window.dispatchEvent(new PopStateEvent('popstate')));
  expect(back).not.toHaveBeenCalled();
  const traverse = vi.spyOn(history, 'back').mockImplementation(() => {});
  const header = setPage.mock.calls.at(-1)![0];
  header.onBack();
  expect(traverse).toHaveBeenCalledTimes(1);
  // The first traversal only removed a just-dismissed sheet.
  act(() => window.dispatchEvent(new PopStateEvent('popstate')));
  expect(traverse).toHaveBeenCalledTimes(2);
  expect(back).not.toHaveBeenCalled();
  traverse.mockRestore();
  history.replaceState(null, '');
  act(() => window.dispatchEvent(new PopStateEvent('popstate')));
  expect(back).toHaveBeenCalledOnce();
  act(() => root.unmount());
  expect(setPage).toHaveBeenLastCalledWith(null);
  host.remove();
});
