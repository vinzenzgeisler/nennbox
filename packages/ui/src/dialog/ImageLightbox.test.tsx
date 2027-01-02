// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ImageLightbox } from './ImageLightbox.js';
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('opens only on activation and closes via button, Escape and backdrop, restoring focus', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const show = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
    this.querySelector('button')?.focus();
  });
  const close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  const originalShow = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    'showModal',
  );
  const originalClose = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    'close',
  );
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: show,
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: close,
  });
  try {
    act(() =>
      root.render(
        <ImageLightbox src="/car.jpg" alt="Honda RS 250" locale="en" />,
      ),
    );
    const trigger = host.querySelector('button')!;
    expect(trigger.getAttribute('aria-label')).toBe(
      'Honda RS 250 · Enlarge image',
    );
    expect(document.querySelector('dialog')).toBeNull();
    for (const method of ['button', 'cancel', 'backdrop']) {
      trigger.focus();
      act(() => trigger.click());
      const modal = document.querySelector('dialog')!;
      expect(show).toHaveBeenCalled();
      expect(modal.getAttribute('aria-label')).toBe('Honda RS 250');
      expect(modal.querySelector('img')?.alt).toBe('Honda RS 250');
      // Not the close button: a touch opening must show no focus ring.
      expect(document.activeElement).toBe(modal);
      expect(
        modal.querySelector('button')!.querySelector('svg'),
      ).not.toBeNull();
      for (const shiftKey of [false, true]) {
        const tab = new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey,
          bubbles: true,
          cancelable: true,
        });
        act(() => modal.querySelector('button')!.dispatchEvent(tab));
        expect(tab.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(modal.querySelector('button'));
      }
      act(() => modal.querySelector('img')!.click());
      expect(document.querySelector('dialog')).toBe(modal);
      // A press on the image whose click is retargeted to the dialog (pointer capture) stays open.
      act(() => {
        modal
          .querySelector('img')!
          .dispatchEvent(new Event('pointerdown', { bubbles: true }));
        modal.click();
      });
      expect(document.querySelector('dialog')).toBe(modal);
      act(() => {
        if (method === 'button') modal.querySelector('button')!.click();
        else if (method === 'cancel')
          modal.dispatchEvent(new Event('cancel', { cancelable: true }));
        else modal.click();
      });
      expect(document.querySelector('dialog')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
    expect(close).toHaveBeenCalledTimes(3);
  } finally {
    act(() => root.unmount());
    host.remove();
    for (const [key, descriptor] of [
      ['showModal', originalShow],
      ['close', originalClose],
    ] as const) {
      if (descriptor)
        Object.defineProperty(HTMLDialogElement.prototype, key, descriptor);
      else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
    }
  }
});
