// @vitest-environment jsdom
import { act, useState } from 'react';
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

function Harness({
  onClose = vi.fn(),
}: {
  onClose?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="opener" onClick={() => setOpen(true)}>
        Öffnen
      </button>
      <BottomSheet
        open={open}
        title="Filter"
        closeLabel="Schließen"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        footer={<button type="button">Fertig</button>}
      >
        <button type="button" id="first">
          Erste
        </button>
        <button type="button" id="second">
          Zweite
        </button>
      </BottomSheet>
    </>
  );
}
function mount(onClose?: () => void) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness onClose={onClose} />));
  const opener = host.querySelector<HTMLButtonElement>('#opener')!;
  opener.focus();
  act(() => opener.click());
  return { opener, dialog: () => host.querySelector('dialog') };
}
function key(target: Element, value: string, shiftKey = false) {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: value,
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

it('renders nothing while closed and a labelled dialog when open', () => {
  host = document.createElement('div');
  root = createRoot(host);
  act(() =>
    root.render(
      <BottomSheet
        open={false}
        title="Filter"
        closeLabel="Zu"
        onClose={vi.fn()}
      >
        x
      </BottomSheet>,
    ),
  );
  expect(host.querySelector('dialog')).toBeNull();
  const { dialog } = mount();
  const element = dialog()!;
  expect(element.hasAttribute('open')).toBe(true);
  expect(
    host.querySelector(`#${element.getAttribute('aria-labelledby')}`)
      ?.textContent,
  ).toBe('Filter');
});

it('moves focus into the sheet and back to the opener on close', () => {
  const { opener, dialog } = mount();
  expect(document.activeElement?.id).toBe('first');
  act(() =>
    dialog()!.querySelector<HTMLElement>('.nb-bottom-sheet-close')!.click(),
  );
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it('keeps Tab inside the sheet in both directions', () => {
  const { dialog } = mount();
  const buttons = [...dialog()!.querySelectorAll<HTMLElement>('button')];
  const last = buttons[buttons.length - 1]!;
  last.focus();
  key(last, 'Tab');
  expect(document.activeElement).toBe(buttons[0]);
  key(buttons[0]!, 'Tab', true);
  expect(document.activeElement).toBe(last);
});

it('closes on Escape, on the platform back gesture (cancel) and on the backdrop', () => {
  const onClose = vi.fn();
  const { dialog } = mount(onClose);
  key(dialog()!.querySelector('#first')!, 'Escape');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(dialog()).toBeNull();

  act(() => host.querySelector<HTMLElement>('#opener')!.click());
  act(() => {
    dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }));
  });
  expect(onClose).toHaveBeenCalledTimes(2);

  act(() => host.querySelector<HTMLElement>('#opener')!.click());
  act(() => dialog()!.click());
  expect(onClose).toHaveBeenCalledTimes(3);
});

it('does not close when the content is tapped', () => {
  const onClose = vi.fn();
  const { dialog } = mount(onClose);
  act(() => dialog()!.querySelector<HTMLElement>('#second')!.click());
  expect(onClose).not.toHaveBeenCalled();
});
