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

function gesture(type: string, x: number, y = 0, pointerType = 'touch') {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    pointerType,
    pointerId: 1,
    clientX: 120 + x,
    clientY: y,
  });
  act(() => host.querySelector('.nb-mrow-main')!.dispatchEvent(event));
}
function swipe(x: number, y = 0, pointerType = 'touch') {
  gesture('pointerdown', 0, 0, pointerType);
  gesture('pointermove', x, y, pointerType);
  gesture('pointerup', x, y, pointerType);
}
it('reveals payment on right swipe without booking, suppresses tap and long press', () => {
  const onAction = vi.fn(),
    onOpen = vi.fn(),
    onLongPress = vi.fn();
  mount(
    <MobileRow
      title="Offener Posten"
      onOpen={onOpen}
      onLongPress={onLongPress}
      swipeRight={{ label: 'Zahlung buchen', onAction }}
    />,
  );
  swipe(90);
  act(() => vi.advanceTimersByTime(600));
  expect(onAction).not.toHaveBeenCalled();
  expect(onLongPress).not.toHaveBeenCalled();
  expect(host.querySelector('.nb-mrow-swipe-action')!.textContent).toBe(
    'Zahlung buchen',
  );
  // Simulate the immediate compatibility click in a fresh swipe.
  swipe(90);
  act(() =>
    host
      .querySelector<HTMLButtonElement>('.nb-mrow-main')!
      .dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
      ),
  );
  expect(onOpen).not.toHaveBeenCalled();
  act(() =>
    host.querySelector<HTMLButtonElement>('.nb-mrow-swipe-action')!.click(),
  );
  expect(onAction).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});
it('left swipe reveals More; the same callback is available in the keyboard menu', () => {
  const onAction = vi.fn();
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeLeft={{ label: 'Mehr', onAction }}
    />,
  );
  swipe(-80);
  expect(host.querySelector('.nb-mrow-swipe-action')!.textContent).toBe('Mehr');
  act(() =>
    host.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click(),
  );
  expect(onAction).toHaveBeenCalledTimes(1);
});
it.each(['mouse', 'pen'])('ignores %s swipe input', (pointerType) => {
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeRight={{ label: 'Zahlung buchen', onAction: vi.fn() }}
    />,
  );
  swipe(90, 0, pointerType);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});
it('locks vertical and diagonal scrolls, ignores short swipes and cancellation', () => {
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeRight={{ label: 'Zahlung buchen', onAction: vi.fn() }}
    />,
  );
  swipe(90, 100);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
  gesture('pointerdown', 0);
  gesture('pointermove', 3, 25);
  gesture('pointermove', 90, 25);
  gesture('pointerup', 90, 25);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
  swipe(30);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
  gesture('pointerdown', 0);
  gesture('pointermove', 90);
  gesture('pointercancel', 90);
  gesture('pointerup', 90);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});
it('never reveals actions while selecting or disabled', () => {
  mount(
    <MobileRow
      title="Eintrag"
      selecting
      onOpen={vi.fn()}
      swipeRight={{ label: 'Zahlung buchen', onAction: vi.fn() }}
    />,
  );
  swipe(90);
  expect(host.querySelector('.nb-mrow-swipe-action, .nb-menu')).toBeNull();
});
it('swallows a touch compatibility click outside the moved row, but not keyboard activation', () => {
  const onAction = vi.fn();
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeRight={{ label: 'Zahlung buchen', onAction }}
    />,
  );
  const elsewhere = document.createElement('button');
  const other = vi.fn();
  elsewhere.addEventListener('click', other);
  host.append(elsewhere);
  swipe(90);
  act(() =>
    elsewhere.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
    ),
  );
  expect(other).not.toHaveBeenCalled();
  act(() =>
    host.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click(),
  );
  expect(onAction).toHaveBeenCalledTimes(1);
});
it('does not turn a completed long press into a swipe', () => {
  const onLongPress = vi.fn();
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      onLongPress={onLongPress}
      swipeRight={{ label: 'Zahlung buchen', onAction: vi.fn() }}
    />,
  );
  gesture('pointerdown', 0);
  act(() => vi.advanceTimersByTime(600));
  gesture('pointermove', 90);
  gesture('pointerup', 90);
  expect(onLongPress).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});

it('accepts a fresh tap on the revealed action before the compatibility-click timeout', () => {
  const onAction = vi.fn();
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeRight={{ label: 'Zahlung buchen', onAction }}
    />,
  );
  swipe(90);
  const action = host.querySelector<HTMLButtonElement>(
    '.nb-mrow-swipe-action',
  )!;
  act(() => {
    action.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    action.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
  expect(onAction).toHaveBeenCalledOnce();
});

it('captures touch delivery beyond the row and accepts a fresh row tap immediately', () => {
  const onOpen = vi.fn();
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={onOpen}
      swipeLeft={{ label: 'Mehr', onAction: vi.fn() }}
    />,
  );
  const main = host.querySelector<HTMLButtonElement>('.nb-mrow-main')!;
  const capture = vi.fn();
  main.setPointerCapture = capture;
  gesture('pointerdown', 0);
  expect(capture).toHaveBeenCalledWith(1);
  gesture('pointermove', -90);
  gesture('pointerleave', -90);
  gesture('pointerup', -90);
  expect(host.querySelector('.nb-mrow-swipe-action')?.textContent).toBe('Mehr');
  gesture('pointerdown', 0);
  gesture('pointerup', 0);
  act(() =>
    main.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }),
    ),
  );
  expect(onOpen).toHaveBeenCalledOnce();
});

it('cancels on lost capture and on a second finger, preserving pinch zoom', () => {
  mount(
    <MobileRow
      title="Eintrag"
      onOpen={vi.fn()}
      swipeLeft={{ label: 'Mehr', onAction: vi.fn() }}
    />,
  );
  gesture('pointerdown', 0);
  gesture('pointermove', -90);
  gesture('lostpointercapture', -90);
  gesture('pointerup', -90);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
  gesture('pointerdown', 0);
  gesture('pointermove', -90);
  const second = new Event('pointerdown', { bubbles: true });
  Object.assign(second, {
    pointerType: 'touch',
    pointerId: 2,
    isPrimary: false,
    clientX: 20,
    clientY: 0,
  });
  act(() => host.querySelector('.nb-mrow-main')!.dispatchEvent(second));
  gesture('pointerup', -90);
  expect(host.querySelector('.nb-mrow-swipe-action')).toBeNull();
});
