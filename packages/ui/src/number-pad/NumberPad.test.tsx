// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { NumberPad } from './NumberPad.js';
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
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(node));
}
const button = (name: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) =>
      item.textContent === name || item.getAttribute('aria-label') === name,
  )!;

function Pad({ max }: { max?: number }) {
  const [value, setValue] = useState('');
  return (
    <>
      <output>{value}</output>
      <NumberPad
        value={value}
        onChange={setValue}
        labels={labels}
        {...(max ? { maxLength: max } : {})}
      />
    </>
  );
}

it('types digits, deletes the last one and clears', () => {
  mount(<Pad />);
  for (const key of ['4', '7', '2']) act(() => button(key).click());
  expect(host.querySelector('output')!.textContent).toBe('472');
  act(() => button('Letzte Ziffer löschen').click());
  expect(host.querySelector('output')!.textContent).toBe('47');
  act(() => button('Leeren').click());
  expect(host.querySelector('output')!.textContent).toBe('');
  expect(button('Leeren').disabled).toBe(true);
});

it('stops at the maximum length', () => {
  mount(<Pad max={2} />);
  for (const key of ['1', '2', '3']) act(() => button(key).click());
  expect(host.querySelector('output')!.textContent).toBe('12');
});

it('has twelve touch keys in the 3 x 4 layout of design X3', () => {
  mount(<Pad />);
  expect(
    [...host.querySelectorAll('button')].map((item) => item.textContent),
  ).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Leeren', '0', '←']);
});

function Search({ onChange = vi.fn() }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState('Mül');
  const [numeric, setNumeric] = useState(false);
  return (
    <NumberPadSearch
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
      numeric={numeric}
      onNumericChange={setNumeric}
      labels={labels}
      actions={<button type="button">Filter</button>}
    />
  );
}

it('switches between the text keyboard and the docked number pad', () => {
  const onChange = vi.fn();
  mount(<Search onChange={onChange} />);
  const input = host.querySelector('input')!;
  expect(input.readOnly).toBe(false);
  expect(input.inputMode).toBe('search');
  expect(host.querySelector('.nb-number-search-pad')).toBeNull();

  act(() => button('Ziffernblock einblenden').click());
  // Text that the pad cannot edit is dropped instead of silently kept.
  expect(onChange).toHaveBeenLastCalledWith('');
  expect(input.readOnly).toBe(true);
  expect(input.inputMode).toBe('none');
  expect(button('Tastatur einblenden').getAttribute('aria-pressed')).toBe(
    'true',
  );
  act(() => button('4').click());
  act(() => button('7').click());
  expect(input.value).toBe('47');
  expect(onChange).toHaveBeenLastCalledWith('47');

  act(() => button('Fertig').click());
  expect(host.querySelector('.nb-number-search-pad')).toBeNull();
  expect(input.readOnly).toBe(false);
  expect(input.value).toBe('47');
});

it('keeps digits when switching to the pad and renders the trailing actions', () => {
  function Digits() {
    const [value, setValue] = useState('12');
    const [numeric, setNumeric] = useState(false);
    return (
      <NumberPadSearch
        value={value}
        onChange={setValue}
        numeric={numeric}
        onNumericChange={setNumeric}
        labels={labels}
        actions={<button type="button">Filter</button>}
      />
    );
  }
  mount(<Digits />);
  act(() => button('Ziffernblock einblenden').click());
  expect(host.querySelector('input')!.value).toBe('12');
  expect(button('Filter')).toBeTruthy();
});

it('clears the field with the clear button', () => {
  mount(<Search />);
  act(() => button('Leeren').click());
  expect(host.querySelector('input')!.value).toBe('');
});

it('search inputs opt out of iOS autofill and keep the results above the keyboard', () => {
  const listeners: Record<string, () => void> = {};
  const viewport = {
    height: 400,
    offsetTop: 0,
    addEventListener: (type: string, fn: () => void) => (listeners[type] = fn),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('visualViewport', viewport);
  Object.defineProperty(window, 'visualViewport', {
    value: viewport,
    configurable: true,
  });
  Object.defineProperty(window, 'innerHeight', {
    value: 700,
    configurable: true,
  });
  mount(
    <NumberPadSearch
      value=""
      onChange={() => undefined}
      numeric={false}
      onNumericChange={() => undefined}
      labels={labels}
      autoFocus
    />,
  );
  const input = host.querySelector('input')!;
  expect(input.getAttribute('autocomplete')).toBe('off');
  expect(input.getAttribute('autocorrect')).toBe('off');
  expect(input.getAttribute('autocapitalize')).toBe('off');
  expect(input.getAttribute('spellcheck')).toBe('false');
  expect(input.getAttribute('enterkeyhint')).toBe('search');
  expect(host.firstElementChild!.parentElement!.style.paddingBottom).toBe(
    '300px',
  );
  vi.unstubAllGlobals();
});

it('without onNumericChange it is a plain system-keyboard search (no 123 switch, no pad; owner decision #487)', () => {
  mount(
    <NumberPadSearch
      value="47"
      onChange={() => undefined}
      labels={{ search: 'Suche', placeholder: 'Name', clear: 'Leeren' }}
    />,
  );
  const field = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  expect(field.getAttribute('inputmode')).toBe('search');
  expect(field.readOnly).toBe(false);
  expect(host.querySelector('.nb-number-search-mode')).toBeNull();
  expect(host.querySelector('.nb-number-search-pad')).toBeNull();
});
