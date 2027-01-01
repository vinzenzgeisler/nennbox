// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { NumberPadSearch } from './NumberPadSearch.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const labels = {
  search: 'Suche',
  placeholder: 'Name oder Nummer',
  numberMode: 'Ziffernblock einblenden',
  textMode: 'Tastatur einblenden',
  clear: 'Leeren',
  backspace: 'Letzte Ziffer löschen',
  done: 'Fertig',
};
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const viewport = {
  height: 400,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};
const listeners = () =>
  viewport.addEventListener.mock.calls
    .filter(([type]) => type === 'resize')
    .map(([, fn]) => fn as () => void);
function resize(height: number) {
  viewport.height = height;
  act(() => listeners().at(-1)!());
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  viewport.addEventListener.mockClear();
  vi.unstubAllGlobals();
});
function mount(
  onKeyboardClose: () => void,
  startNumeric = false,
  height = 400,
) {
  vi.stubGlobal('visualViewport', viewport);
  Object.defineProperty(window, 'visualViewport', {
    value: viewport,
    configurable: true,
  });
  Object.defineProperty(window, 'innerHeight', {
    value: 700,
    configurable: true,
  });
  viewport.height = height;
  function Search() {
    const [numeric, setNumeric] = useState(startNumeric);
    return (
      <NumberPadSearch
        value=""
        onChange={() => undefined}
        numeric={numeric}
        onNumericChange={setNumeric}
        labels={labels}
        autoFocus
        onKeyboardClose={onKeyboardClose}
      />
    );
  }
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Search />));
}

it('ends the search once when the open keyboard goes away', () => {
  const close = vi.fn();
  mount(close);
  resize(380);
  expect(close).not.toHaveBeenCalled();
  resize(700);
  expect(close).toHaveBeenCalledTimes(1);
  resize(700);
  expect(close).toHaveBeenCalledTimes(1);
});

it('does not close when no keyboard was ever open', () => {
  const close = vi.fn();
  mount(close, false, 700);
  resize(700);
  expect(close).not.toHaveBeenCalled();
});

it('keeps the search when switching to the number pad', () => {
  const close = vi.fn();
  mount(close);
  const toggle = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Ziffernblock einblenden"]',
  )!;
  act(() => toggle.click());
  expect(host.querySelector('.nb-number-search-pad')).not.toBeNull();
  expect(close).not.toHaveBeenCalled();
});

it('never listens while the number pad is shown', () => {
  const close = vi.fn();
  mount(close, true);
  expect(listeners()).toHaveLength(0);
});
