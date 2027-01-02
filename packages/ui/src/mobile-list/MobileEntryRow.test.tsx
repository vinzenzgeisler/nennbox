// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileEntryRow } from './MobileEntryRow.js';
import { SelectModeBar } from './SelectModeBar.js';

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
const row = (over: Partial<Parameters<typeof MobileEntryRow>[0]> = {}) => (
  <MobileEntryRow
    number="47"
    name="Tom Probe"
    detail="Klasse C"
    status="Zugelassen"
    tone="zu"
    missing={[
      { key: 'payment', label: 'Zahlung fehlt', short: 'Startgeld' },
      { key: 'documents', label: 'Unterlagen fehlen', short: 'Unterlagen' },
    ]}
    selecting={false}
    checked={false}
    selectLabel="Tom Probe auswählen"
    onOpen={vi.fn()}
    onToggle={vi.fn()}
    onLongPress={vi.fn()}
    {...over}
  />
);
function pointer(target: Element, type: string, init: PointerEventInit = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    pointerType: 'touch',
    clientX: 0,
    clientY: 0,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

it('shows number, name, status pill, class and "Fehlt: …" as text, without counter or per-row menu, photo only in the hidden leading slot', () => {
  mount(row());
  const text = host.textContent!;
  expect(text).toContain('47');
  expect(text).toContain('Tom Probe');
  expect(host.querySelector('.nb-mrow-pill')!.textContent).toBe('Zugelassen');
  expect(host.querySelector('.nb-mrow-pill')!.getAttribute('data-tone')).toBe(
    'zu',
  );
  expect(text).toContain('Klasse C');
  expect(host.querySelector('.nb-mrow-missing')!.textContent).toBe(
    'Fehlt: Startgeld · Unterlagen',
  );
  expect(host.querySelector('.nb-visually-hidden')!.textContent).toBe(
    'Zahlung fehlt, Unterlagen fehlen',
  );
  expect(text).not.toMatch(/\d von \d/);
  expect(host.querySelector('.nb-menu')).toBeNull();
  // Since #505 the photo slot leads the row; it is decorative (aria-hidden).
  expect(
    [...host.querySelectorAll('img, [role="img"]')].every((node) =>
      node.closest('.nb-mrow-photo[aria-hidden="true"]'),
    ),
  ).toBe(true);
  expect(host.querySelector('.nb-mrow-chevron')).not.toBeNull();
});

it('names at most two missing items and counts the rest', () => {
  mount(
    row({
      missing: ['A', 'B', 'C', 'D'].map((short) => ({
        key: short,
        label: `${short} fehlt`,
        short,
      })),
    }),
  );
  expect(host.querySelector('.nb-mrow-missing')!.textContent).toBe(
    'Fehlt: A · B + 2',
  );
  mount(row({ missing: [] }));
  expect(host.querySelector('.nb-mrow-missing')).toBeNull();
});

it('marks an unassigned number as a wish for assistive technology', () => {
  mount(row({ number: null, numberLabel: '12' }));
  expect(
    host.querySelector('.nb-mrow-number')!.getAttribute('aria-label'),
  ).toBe('Wunschnummer 12');
  expect(host.querySelector('.nb-mrow-number')!.textContent).toBe('Wunsch 12');
  mount(row({ number: null, numberLabel: null }));
  // The number now lives in the meta line; without one there is nothing to show.
  expect(host.querySelector('.nb-mrow-number')).toBeNull();
});

it('shows the start number in the meta line and the photo in front', () => {
  mount(row({ number: '169', detail: 'M4 · 250', imageUrl: '/car.jpg' }));
  expect(host.querySelector('.nb-mrow-detail')!.textContent).toBe(
    'Nr. 169 · M4 · 250',
  );
  const img = host.querySelector<HTMLImageElement>('.nb-mrow-photo img')!;
  expect(img.getAttribute('src')).toBe('/car.jpg');
  expect(img.getAttribute('loading')).toBe('lazy');
  expect([img.width, img.height]).toEqual([48, 48]);
  mount(row({ imageUrl: null }));
  expect(host.querySelector('.nb-mrow-photo img')).toBeNull();
  expect(host.querySelector('.nb-mrow-photo svg')).not.toBeNull();
});

it('opens on tap and has no checkbox outside selection mode', () => {
  const onOpen = vi.fn();
  mount(row({ onOpen }));
  expect(host.querySelector('[role="checkbox"]')).toBeNull();
  act(() => host.querySelector<HTMLElement>('.nb-mrow-main')!.click());
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('starts selecting on a touch long press and swallows the click after it', () => {
  const onLongPress = vi.fn();
  const onOpen = vi.fn();
  mount(row({ onLongPress, onOpen }));
  const main = host.querySelector<HTMLElement>('.nb-mrow-main')!;
  pointer(main, 'pointerdown');
  act(() => vi.advanceTimersByTime(499));
  expect(onLongPress).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(2));
  expect(onLongPress).toHaveBeenCalledTimes(1);
  pointer(main, 'pointerup');
  act(() => main.click());
  expect(onOpen).not.toHaveBeenCalled();
  act(() => main.click());
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('swallows the release click even when it lands on another element', () => {
  const onLongPress = vi.fn();
  const onOpen = vi.fn();
  mount(row({ onLongPress, onOpen }));
  const main = host.querySelector<HTMLElement>('.nb-mrow-main')!;
  pointer(main, 'pointerdown');
  act(() => vi.advanceTimersByTime(600));
  const elsewhere = document.createElement('button');
  const other = vi.fn();
  elsewhere.addEventListener('click', other);
  host.append(elsewhere);
  pointer(main, 'pointerup');
  act(() => elsewhere.click());
  expect(other).not.toHaveBeenCalled();
  act(() => elsewhere.click());
  expect(other).toHaveBeenCalledTimes(1);
  // No click after the release: the shield expires instead of eating a later tap.
  pointer(main, 'pointerdown');
  act(() => vi.advanceTimersByTime(600));
  pointer(main, 'pointerup');
  act(() => vi.advanceTimersByTime(400));
  act(() => elsewhere.click());
  expect(other).toHaveBeenCalledTimes(2);
});

it('cancels the long press on release, on movement and for mouse pointers', () => {
  const onLongPress = vi.fn();
  mount(row({ onLongPress }));
  const main = host.querySelector<HTMLElement>('.nb-mrow-main')!;
  pointer(main, 'pointerdown');
  pointer(main, 'pointerup');
  act(() => vi.advanceTimersByTime(800));
  pointer(main, 'pointerdown');
  pointer(main, 'pointermove', { clientX: 40, clientY: 0 });
  act(() => vi.advanceTimersByTime(800));
  pointer(main, 'pointerdown', { pointerType: 'mouse' });
  act(() => vi.advanceTimersByTime(800));
  expect(onLongPress).not.toHaveBeenCalled();
});

it('becomes a checkbox in selection mode and toggles on tap', () => {
  const onToggle = vi.fn();
  const onOpen = vi.fn();
  mount(row({ selecting: true, checked: true, onToggle, onOpen }));
  const box = host.querySelector<HTMLElement>('[role="checkbox"]')!;
  expect(box.getAttribute('aria-checked')).toBe('true');
  expect(box.getAttribute('aria-label')).toBe('Tom Probe auswählen');
  act(() => box.click());
  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
});

it('selection bar announces the count and offers Fertig and Alle', () => {
  const onDone = vi.fn();
  const onAll = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <SelectModeBar
        label="Auswahl"
        summary="2 ausgewählt"
        doneLabel="Fertig"
        onDone={onDone}
        selectAllLabel="Alle"
        onSelectAll={onAll}
      >
        <button type="button">Zulassen</button>
      </SelectModeBar>,
    ),
  );
  expect(
    host.querySelector('[role="region"]')!.getAttribute('aria-label'),
  ).toBe('Auswahl');
  expect(host.querySelector('[role="status"]')!.textContent).toBe(
    '2 ausgewählt',
  );
  expect(document.activeElement!.textContent).toBe('Fertig');
  const buttons = host.querySelectorAll('button');
  act(() => buttons[0]!.click());
  act(() => buttons[1]!.click());
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onAll).toHaveBeenCalledTimes(1);
});
