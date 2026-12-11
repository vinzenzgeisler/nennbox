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

const tick = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

it('adds a history entry on open and closes on browser Back', async () => {
  const onClose = vi.fn();
  const before = window.history.length;
  const { dialog } = mount(onClose);
  await tick();
  expect(window.history.length).toBe(before + 1);
  expect(window.history.state).toHaveProperty('nbSheet');
  await act(async () => {
    window.history.back();
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(dialog()).toBeNull();
  expect(window.history.state?.nbSheet).toBeUndefined();
});

it('removes its history entry again when closed by the button', async () => {
  const onClose = vi.fn();
  const { dialog } = mount(onClose);
  await tick();
  const stateOpen = window.history.state;
  expect(stateOpen).toHaveProperty('nbSheet');
  await act(async () => {
    host.querySelector<HTMLElement>('.nb-bottom-sheet-close')!.click();
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(dialog()).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(window.history.state?.nbSheet).toBeUndefined();
});

it('does not touch history when unmounted before the entry was pushed', async () => {
  const push = vi.spyOn(window.history, 'pushState');
  const back = vi.spyOn(window.history, 'back');
  mount();
  act(() => root.unmount());
  await tick();
  expect(push).not.toHaveBeenCalled();
  expect(back).not.toHaveBeenCalled();
  push.mockRestore();
  back.mockRestore();
  root = createRoot(host);
});

it('leaves history alone when the view pushed its own entry while closing', async () => {
  const { dialog } = mount();
  await tick();
  const entry = window.history.length;
  const back = vi.spyOn(window.history, 'back');
  await act(async () => {
    // A view that stores a filter in the URL copies the current state.
    window.history.pushState(window.history.state, '', '?filter=1');
    host.querySelector<HTMLElement>('.nb-bottom-sheet-close')!.click();
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(dialog()).toBeNull();
  expect(back).not.toHaveBeenCalled();
  expect(window.history.length).toBe(entry + 1);
  back.mockRestore();
});

it('leaves history alone when the view replaced the URL while closing', async () => {
  const { dialog } = mount();
  await tick();
  const back = vi.spyOn(window.history, 'back');
  await act(async () => {
    window.history.replaceState(window.history.state, '', '?filter=2');
    host.querySelector<HTMLElement>('.nb-bottom-sheet-close')!.click();
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(dialog()).toBeNull();
  expect(back).not.toHaveBeenCalled();
  back.mockRestore();
});

it('reuses the waiting entry when a sheet is reopened right away', async () => {
  const { opener } = mount();
  await tick();
  const entry = window.history.length;
  await act(async () => {
    host.querySelector<HTMLElement>('.nb-bottom-sheet-close')!.click();
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
  act(() => opener.click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(window.history.length).toBe(entry);
  expect(window.history.state).toHaveProperty('nbSheet');
});
