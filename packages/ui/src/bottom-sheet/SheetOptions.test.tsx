// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { SheetOptions } from './SheetOptions.js';
import { FilterChips } from '../mobile-list/FilterChips.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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
const options = [
  { key: 'all', label: 'Alle', count: 12 },
  { key: 'zu', label: 'Zugelassen', count: 5, tone: 'zu' as const },
];

it('is a radio group with the current choice checked and focus-ready', () => {
  const onChoose = vi.fn();
  mount(
    <SheetOptions
      label="Status"
      options={options}
      value="zu"
      onChoose={onChoose}
    />,
  );
  const group = host.querySelector('[role="radiogroup"]')!;
  expect(group.getAttribute('aria-label')).toBe('Status');
  const radios = [...host.querySelectorAll<HTMLElement>('[role="radio"]')];
  expect(radios.map((item) => item.getAttribute('aria-checked'))).toEqual([
    'false',
    'true',
  ]);
  expect(radios[1]!.hasAttribute('data-autofocus')).toBe(true);
  expect(radios[0]!.textContent).toContain('12');
  act(() => radios[0]!.click());
  expect(onChoose).toHaveBeenCalledWith('all');
});

it('renders commands without radio semantics in action mode', () => {
  mount(
    <SheetOptions
      label="Status ändern"
      mode="action"
      options={options}
      onChoose={vi.fn()}
    />,
  );
  expect(host.querySelector('[role="radio"]')).toBeNull();
  expect(host.querySelector('[role="group"]')).not.toBeNull();
});

it('lets a chip open its chooser and another be removed with a spoken label', () => {
  const onPress = vi.fn();
  const onRemove = vi.fn();
  mount(
    <FilterChips
      label="Aktive Filter"
      chips={[
        { id: 'status', label: 'Status: Alle', onPress, haspopup: true },
        {
          id: 'class',
          label: 'Klasse: C',
          removeLabel: 'Klassenfilter entfernen',
          onRemove,
        },
      ]}
    />,
  );
  const [chooser, removable] = [...host.querySelectorAll('button')];
  expect(chooser!.getAttribute('aria-haspopup')).toBe('dialog');
  act(() => chooser!.click());
  expect(onPress).toHaveBeenCalled();
  expect(removable!.getAttribute('aria-label')).toBe('Klassenfilter entfernen');
  act(() => removable!.click());
  expect(onRemove).toHaveBeenCalled();
});

it('keeps a disabled action visible but not pressable', () => {
  const onChoose = vi.fn();
  mount(
    <SheetOptions
      label="Aktionen"
      mode="action"
      options={[
        { key: 'a', label: 'Senden' },
        { key: 'b', label: 'Erinnern', disabled: true },
      ]}
      onChoose={onChoose}
    />,
  );
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')];
  expect(buttons.map((button) => button.disabled)).toEqual([false, true]);
  act(() => buttons[1]!.click());
  expect(onChoose).not.toHaveBeenCalled();
});
