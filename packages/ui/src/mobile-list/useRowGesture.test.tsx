// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileRow } from './MobileRow.js';

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const opened = vi.fn();
const action = vi.fn();
const longPress = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) =>
    window.clearTimeout(id),
  );
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  render();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function render(selecting = false) {
  act(() =>
    root.render(
      <ul>
        {['First', 'Second'].map((title) => (
          <MobileRow
            key={title}
            title={title}
            selecting={selecting}
            onOpen={opened}
            onLongPress={longPress}
            swipeLeft={{ label: 'More', onAction: action }}
            swipeRight={{ label: 'Book', onAction: action }}
          />
        ))}
      </ul>,
    ),
  );
}
const main = (index = 0) =>
  host.querySelectorAll<HTMLButtonElement>('.nb-mrow-main')[index]!;
const revealed = () =>
  host.querySelector<HTMLButtonElement>('.nb-mrow-swipe-action');
function pointer(type: string, dx = 0, dy = 0, index = 0, extra = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    pointerType: 'touch',
    pointerId: 1,
    isPrimary: true,
    clientX: 120 + dx,
    clientY: 100 + dy,
    ...extra,
  });
  act(() => main(index).dispatchEvent(event));
}
function swipe(dx: number, index = 0) {
  pointer('pointerdown', 0, 0, index);
  pointer('pointermove', dx, 0, index);
  pointer('pointerup', dx, 0, index);
}
function click(target: Element, detail = 1) {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    detail,
  });
  act(() => target.dispatchEvent(event));
  return event;
}
const frame = () => act(() => vi.advanceTimersByTime(16));

it('tracks horizontal intent at 8px without animation and settles at the measured action width', () => {
  pointer('pointerdown');
  pointer('pointermove', 7);
  expect(revealed()).toBeNull();
  pointer('pointermove', 8, 2);
  expect(revealed()?.disabled).toBe(true);
  revealed()!.getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
  pointer('pointermove', 70, 3);
  frame();
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '70px',
  );
  expect(main().hasAttribute('data-row-dragging')).toBe(true);
  pointer('pointerup', 70, 3);
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '100px',
  );
  expect(main().hasAttribute('data-row-dragging')).toBe(false);
  expect(revealed()?.disabled).toBe(false);
  expect(action).not.toHaveBeenCalled();
  expect(longPress).not.toHaveBeenCalled();
});

it.each([
  [7, 8],
  [8, 8],
  [8, 6],
  [0, 20],
])('never upgrades vertical or diagonal intent (%i,%i) to a swipe', (x, y) => {
  pointer('pointerdown');
  pointer('pointermove', x, y);
  pointer('pointermove', 90, 20);
  pointer('pointerup', 90, 20);
  expect(revealed()).toBeNull();
  expect(main().hasAttribute('data-row-dragging')).toBe(false);
});
it.each([55, -55])('springs back below the 56px threshold (%i)', (dx) => {
  pointer('pointerdown');
  pointer('pointermove', dx);
  frame();
  expect(
    main().parentElement!.style.getPropertyValue('--nb-row-offset'),
  ).not.toBe('0px');
  pointer('pointerup', dx);
  expect(revealed()).toBeNull();
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '0px',
  );
});
it.each([56, -56])('opens at the inclusive 56px threshold (%i)', (dx) => {
  swipe(dx);
  expect(revealed()?.disabled).toBe(false);
  expect(revealed()?.textContent).toBe(dx > 0 ? 'Book' : 'More');
});
it.each(['pointercancel', 'lostpointercapture'])(
  'cancels pending frames on %s',
  (type) => {
    pointer('pointerdown');
    pointer('pointermove', 90);
    pointer(type, 90);
    frame();
    pointer('pointerup', 90);
    expect(revealed()).toBeNull();
    expect(
      main().parentElement!.style.getPropertyValue('--nb-row-offset'),
    ).toBe('0px');
    expect(main().hasAttribute('data-row-dragging')).toBe(false);
  },
);
it('caps an over-long pull so the page background never shows behind the row', () => {
  pointer('pointerdown');
  pointer('pointermove', 8, 2);
  revealed()!.getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
  pointer('pointermove', 900, 3);
  frame();
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '116px',
  );
  expect(
    readFileSync('packages/ui/src/mobile-list/mobile-gesture.css', 'utf8'),
  ).toMatch(
    /\.nb-mrow\[data-swipe\] \{[^}]*background: var\(--nb-brand-subtle\)/,
  );
});

it('keeps the settled row open on normal implicit capture release', () => {
  swipe(90);
  pointer('lostpointercapture', 90);
  expect(revealed()?.textContent).toBe('Book');
});
it('closes a settled row by dragging back toward its origin', () => {
  swipe(90);
  pointer('pointerdown');
  pointer('pointermove', -50);
  pointer('pointerup', -50);
  expect(revealed()).toBeNull();
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '0px',
  );
});
it.each([0, 23, 1001, 1024])(
  'reserves viewport edge x=%i for browser navigation',
  (x) => {
    const capture = vi.fn();
    main().setPointerCapture = capture;
    pointer('pointerdown', 0, 0, 0, { clientX: x });
    pointer('pointermove', 90);
    pointer('pointerup', 90);
    expect(revealed()).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  },
);
it('preserves ordinary taps, keyboard activation and fresh presses after a swipe', () => {
  pointer('pointerdown');
  pointer('pointermove', 4, 3);
  pointer('pointerup', 4, 3);
  expect(click(main()).defaultPrevented).toBe(false);
  swipe(90);
  expect(click(main()).defaultPrevented).toBe(true);
  expect(opened).toHaveBeenCalledTimes(1);
  expect(click(main(), 0).defaultPrevented).toBe(false);
  swipe(90);
  pointer('pointerdown');
  pointer('pointerup');
  expect(click(main()).defaultPrevented).toBe(false);
  expect(opened).toHaveBeenCalledTimes(3);
});
it('expires compatibility-click suppression if no click arrives', () => {
  swipe(90);
  act(() => vi.advanceTimersByTime(401));
  expect(click(main()).defaultPrevented).toBe(false);
});
it('closes on an outside press without swallowing the new tap', () => {
  swipe(90);
  act(() =>
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
  );
  expect(revealed()).toBeNull();
  expect(click(main()).defaultPrevented).toBe(false);
});
it.each(['scroll', 'blur'])(
  'closes on %s and cancels pending movement',
  (type) => {
    pointer('pointerdown');
    pointer('pointermove', 90);
    act(() => window.dispatchEvent(new Event(type)));
    frame();
    pointer('pointerup', 90);
    expect(revealed()).toBeNull();
    expect(
      main().parentElement!.style.getPropertyValue('--nb-row-offset'),
    ).toBe('0px');
  },
);
it('closes the previous row when opening another', () => {
  swipe(90);
  swipe(-90, 1);
  expect(host.querySelectorAll('.nb-mrow-swipe-action')).toHaveLength(1);
  expect(main().parentElement?.hasAttribute('data-swipe')).toBe(false);
  expect(main(1).parentElement?.getAttribute('data-swipe')).toBe('left');
});
it('clears drag state on selection and does not reopen stale actions afterwards', () => {
  pointer('pointerdown');
  pointer('pointermove', 90);
  render(true);
  frame();
  render();
  expect(revealed()).toBeNull();
  expect(main().parentElement!.style.getPropertyValue('--nb-row-offset')).toBe(
    '0px',
  );
});
it('cancels long press as soon as horizontal intent locks, even below its movement tolerance', () => {
  pointer('pointerdown');
  pointer('pointermove', 8);
  act(() => vi.advanceTimersByTime(600));
  expect(longPress).not.toHaveBeenCalled();
  expect(revealed()?.disabled).toBe(true);
  pointer('pointerup', 8);
  expect(revealed()).toBeNull();
});
it('closes a settled row on a non-bubbling nested scroll', () => {
  swipe(90);
  act(() => main().dispatchEvent(new Event('scroll')));
  expect(revealed()).toBeNull();
});
it('keeps the existing menu usable and closes the swipe before showing it', () => {
  swipe(90);
  const menu =
    main().parentElement!.querySelector<HTMLDetailsElement>('details')!;
  act(() => menu.querySelector<HTMLElement>('summary')!.click());
  expect(revealed()).toBeNull();
  expect(menu.open).toBe(true);
  expect(action).not.toHaveBeenCalled();
});
it('uses native pan-y and pinch zoom, immediate dragging and a reduced-motion override', () => {
  const css = readFileSync(
    'packages/ui/src/mobile-list/mobile-gesture.css',
    'utf8',
  );
  expect(css).toContain('touch-action: pan-y pinch-zoom');
  expect(css).toContain('translate3d(var(--nb-row-offset, 0), 0, 0)');
  expect(css).toContain(
    '.nb-mrow-main[data-row-dragging] ~ .nb-mrow-tools {\n  transition: none;',
  );
  expect(
    css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)')),
  ).toContain('transition: none;');
});
