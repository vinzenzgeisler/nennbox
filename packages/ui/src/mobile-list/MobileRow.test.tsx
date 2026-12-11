// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileRow } from './MobileRow.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  host?.remove();
});
function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<ul>{node}</ul>));
}
function touch(target: Element, type: string) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerType: 'touch', clientX: 0, clientY: 0 });
  act(() => {
    target.dispatchEvent(event);
  });
}

it('shows title, detail and value in one button that opens on tap', () => {
  const onOpen = vi.fn();
  mount(
    <MobileRow
      title="Anna Muster"
      detail="Offen · Überweisung"
      value="45,00 €"
      valueNote="fällig 12.12."
      tone="vor"
      onOpen={onOpen}
    />,
  );
  const button = host.querySelector('button')!;
  expect(button.textContent).toContain('Anna Muster');
  expect(button.textContent).toContain('Offen · Überweisung');
  expect(button.textContent).toContain('45,00 €');
  expect(button.textContent).toContain('fällig 12.12.');
  expect(host.querySelector('.nb-mrow-dot')?.getAttribute('data-tone')).toBe(
    'vor',
  );
  act(() => button.click());
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('starts selecting on a long press and acts as a checkbox while selecting', () => {
  const onLongPress = vi.fn();
  const onToggle = vi.fn();
  const onOpen = vi.fn();
  mount(
    <MobileRow
      title="Anna Muster"
      selectLabel="Anna Muster auswählen"
      onOpen={onOpen}
      onLongPress={onLongPress}
      onToggle={onToggle}
    />,
  );
  touch(host.querySelector('button')!, 'pointerdown');
  act(() => {
    vi.advanceTimersByTime(600);
  });
  expect(onLongPress).toHaveBeenCalledTimes(1);
  act(() =>
    root.render(
      <ul>
        <MobileRow
          title="Anna Muster"
          selectLabel="Anna Muster auswählen"
          selecting
          checked
          menu={<span>Menü</span>}
          onOpen={onOpen}
          onLongPress={onLongPress}
          onToggle={onToggle}
        />
      </ul>,
    ),
  );
  // The click that ends the long press is swallowed once; let that guard expire.
  touch(host.querySelector('button')!, 'pointerup');
  act(() => {
    vi.advanceTimersByTime(400);
  });
  const box = host.querySelector('[role="checkbox"]')!;
  expect(box.getAttribute('aria-checked')).toBe('true');
  expect(box.getAttribute('aria-label')).toBe('Anna Muster auswählen');
  expect(host.textContent).not.toContain('Menü');
  act(() => (box as HTMLElement).click());
  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
});

it('has no long press and no checkbox role when selection is not offered', () => {
  const onOpen = vi.fn();
  mount(<MobileRow title="Ticket" onOpen={onOpen} />);
  expect(host.querySelector('[role="checkbox"]')).toBeNull();
  touch(host.querySelector('button')!, 'pointerdown');
  act(() => {
    vi.advanceTimersByTime(900);
  });
  act(() => host.querySelector('button')!.click());
  expect(onOpen).toHaveBeenCalledTimes(1);
});
