// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { BottomSheet } from './BottomSheet.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

function mount(onClose = vi.fn()) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <BottomSheet
        open
        title="Aktionen"
        closeLabel="Schließen"
        onClose={onClose}
      >
        <p>Inhalt</p>
      </BottomSheet>,
    ),
  );
  return onClose;
}

function drag(target: Element, dy: number, ms: number) {
  const fire = (type: string, y: number, t: number) =>
    act(() => {
      const event = new MouseEvent(type, { bubbles: true, clientY: y });
      Object.assign(event, { pointerId: 1, pointerType: 'touch' });
      Object.defineProperty(event, 'timeStamp', { value: t });
      target.dispatchEvent(event);
    });
  fire('pointerdown', 100, 0);
  fire('pointermove', 100 + dy / 2, ms / 2);
  fire('pointermove', 100 + dy, ms);
  fire('pointerup', 100 + dy, ms);
}

const sheet = () => document.querySelector<HTMLElement>('.nb-bottom-sheet')!;

it('closes on a long downward swipe of the header', () => {
  const onClose = mount();
  drag(document.querySelector('.nb-bottom-sheet header')!, 140, 400);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('closes on a fast flick of the grip', () => {
  const onClose = mount();
  drag(document.querySelector('.nb-bottom-sheet-handle')!, 40, 40);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('springs back and stays open on a short slow drag', () => {
  const onClose = mount();
  drag(document.querySelector('.nb-bottom-sheet header')!, 40, 600);
  expect(onClose).not.toHaveBeenCalled();
  expect(sheet().style.translate).toBe('');
});

it('does not start a drag from the body content', () => {
  const onClose = mount();
  drag(document.querySelector('.nb-bottom-sheet-body')!, 200, 100);
  expect(onClose).not.toHaveBeenCalled();
});

it('locks body scroll while open and releases on unmount', () => {
  mount();
  expect(document.body.style.position).toBe('fixed');
  act(() => root.unmount());
  expect(document.body.style.position).toBe('');
  root = createRoot(host);
});

it('declares scroll containment and no touch panning on the handle', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(
    'packages/ui/src/bottom-sheet/bottom-sheet.css',
    'utf8',
  );
  expect(css).toMatch(
    /\.nb-bottom-sheet-body \{[^}]*overscroll-behavior: contain/,
  );
  expect(css).toMatch(/touch-action: none/);
});
