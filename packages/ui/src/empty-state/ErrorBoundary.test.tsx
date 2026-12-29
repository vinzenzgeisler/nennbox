// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary.js';
it('contains render failures and never exposes the thrown detail', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host, { onCaughtError: () => {} });
  function Broken(): never {
    throw new Error('private backend detail');
  }
  try {
    await act(async () =>
      root.render(
        <div>
          <nav>Navigation bleibt</nav>
          <ErrorBoundary fallback={<p role="alert">Erneut versuchen</p>}>
            <Broken />
          </ErrorBoundary>
        </div>,
      ),
    );
    expect(host.textContent).toBe('Navigation bleibtErneut versuchen');
    expect(host.textContent).not.toContain('private backend detail');
    await act(async () =>
      root.render(
        <ErrorBoundary key="other-view" fallback="Fehler">
          Andere Ansicht
        </ErrorBoundary>,
      ),
    );
    expect(host.textContent).toBe('Andere Ansicht');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
