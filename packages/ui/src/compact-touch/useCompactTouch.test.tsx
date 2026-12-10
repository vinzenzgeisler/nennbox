// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { COMPACT_TOUCH_QUERY, useCompactTouch } from './useCompactTouch.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  vi.unstubAllGlobals();
});

function Probe() {
  return <p>{useCompactTouch() ? 'compact' : 'wide'}</p>;
}
function render() {
  const host = document.createElement('div');
  root = createRoot(host);
  act(() => root!.render(<Probe />));
  return host;
}

it('stays on the desktop layout when matchMedia is unavailable', () => {
  vi.stubGlobal('matchMedia', undefined);
  expect(render().textContent).toBe('wide');
});

it('follows the media query, including later changes', () => {
  let matches = false;
  let notify: () => void = () => undefined;
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe(COMPACT_TOUCH_QUERY);
    return {
      get matches() {
        return matches;
      },
      addEventListener: (_: string, listener: () => void) => {
        notify = listener;
      },
      removeEventListener: () => undefined,
    };
  });
  const host = render();
  expect(host.textContent).toBe('wide');
  matches = true;
  act(() => notify());
  expect(host.textContent).toBe('compact');
});

it('limits the phone layout to 600 px or touch up to the bottom-bar breakpoint', () => {
  expect(COMPACT_TOUCH_QUERY).toContain('(max-width: 600px)');
  expect(COMPACT_TOUCH_QUERY).toContain(
    '(pointer: coarse) and (max-width: 860px)',
  );
});
