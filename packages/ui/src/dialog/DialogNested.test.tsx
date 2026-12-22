// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Dialog } from './Dialog.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('ignores close and cancel from a nested sheet but handles its own events', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const onClose = vi.fn();
  try {
    act(() =>
      root.render(
        <Dialog open title="Security" closeLabel="Close" onClose={onClose}>
          <dialog aria-label="Passkey actions" />
        </Dialog>,
      ),
    );
    const [outer, inner] = host.querySelectorAll('dialog');
    for (const type of ['close', 'cancel']) {
      act(() =>
        inner!.dispatchEvent(
          new Event(type, { bubbles: true, cancelable: true }),
        ),
      );
      expect(onClose).not.toHaveBeenCalled();
    }
    act(() => outer!.dispatchEvent(new Event('cancel', { cancelable: true })));
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => outer!.dispatchEvent(new Event('close')));
    expect(onClose).toHaveBeenCalledTimes(2);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
