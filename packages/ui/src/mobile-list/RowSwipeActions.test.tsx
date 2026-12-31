// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RowSwipeActions } from './RowSwipeActions.js';

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let button: HTMLButtonElement;
const action = vi.fn();
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <RowSwipeActions
        revealed="left"
        swipeLeft={{ label: 'Mehr', onAction: action }}
        close={close}
      />,
    ),
  );
  button = host.querySelector('.nb-mrow-swipe-action')!;
  button.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 100, bottom: 44 }) as DOMRect;
});
afterEach(() => {
  window.dispatchEvent(new Event('pointerdown'));
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function pointer(type: string, values: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(
    event,
    {
      pointerType: 'touch',
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 10,
    },
    values,
  );
  act(() => button.dispatchEvent(event));
}
function tap() {
  pointer('pointerdown');
  pointer('pointerup');
}
function click(target: HTMLElement) {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    detail: 1,
  });
  act(() => target.dispatchEvent(event));
  return event;
}
it('activates a valid touch release even when the browser emits no click', () => {
  tap();
  expect(action).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});
it('swallows the compatibility click even after the action moves the layout, but not a fresh press', () => {
  const underlying = document.createElement('button');
  const opened = vi.fn();
  underlying.addEventListener('click', opened);
  host.append(underlying);
  tap();
  expect(click(underlying).defaultPrevented).toBe(true);
  expect(opened).not.toHaveBeenCalled();
  expect(action).toHaveBeenCalledOnce();
  act(() =>
    underlying.dispatchEvent(new Event('pointerdown', { bubbles: true })),
  );
  expect(click(underlying).defaultPrevented).toBe(false);
  expect(opened).toHaveBeenCalledOnce();
});
it('does not execute twice when the browser does synthesize click', () => {
  tap();
  click(button);
  expect(action).toHaveBeenCalledOnce();
});
it('keeps keyboard activation available while a compatibility click is pending', () => {
  tap();
  act(() => button.click());
  expect(action).toHaveBeenCalledTimes(2);
});
it('does not activate after movement or a release outside the button', () => {
  pointer('pointerdown');
  pointer('pointermove', { clientX: 40 });
  pointer('pointerup', { clientX: 40 });
  click(button);
  expect(action).not.toHaveBeenCalled();
  pointer('pointerdown');
  pointer('pointerup', { clientX: 150 });
  click(button);
  expect(action).not.toHaveBeenCalled();
});
it.each(['pointercancel', 'lostpointercapture'])(
  'does not activate after %s',
  (type) => {
    pointer('pointerdown');
    pointer(type);
    pointer('pointerup');
    expect(action).not.toHaveBeenCalled();
  },
);
it('does not activate a drag preview', () => {
  act(() =>
    root.render(
      <RowSwipeActions
        revealed="left"
        swipeLeft={{ label: 'Mehr', onAction: action }}
        close={close}
        disabled
      />,
    ),
  );
  tap();
  click(button);
  expect(button.disabled).toBe(true);
  expect(action).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
});

it('rejects a second finger and leaves mouse activation on native click', () => {
  pointer('pointerdown');
  pointer('pointerdown', { pointerId: 2, isPrimary: false });
  pointer('pointerup');
  expect(action).not.toHaveBeenCalled();
  pointer('pointerdown', { pointerType: 'mouse' });
  pointer('pointerup', { pointerType: 'mouse' });
  expect(action).not.toHaveBeenCalled();
  click(button);
  expect(action).toHaveBeenCalledOnce();
});
