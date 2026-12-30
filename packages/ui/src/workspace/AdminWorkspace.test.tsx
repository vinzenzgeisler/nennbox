// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminWorkspace } from './AdminWorkspace.js';

afterEach(() => vi.unstubAllGlobals());

it('publishes the visible main height so sticky columns fit under the header', () => {
  let notify: () => void = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <AdminWorkspace navigation={<nav />} header={<header />}>
        content
      </AdminWorkspace>,
    ),
  );
  const workspace = host.querySelector<HTMLElement>('.nb-admin-workspace')!;
  const main = host.querySelector<HTMLElement>('.nb-admin-workspace-main')!;
  Object.defineProperty(main, 'clientHeight', { value: 602 });
  act(() => notify());
  expect(workspace.style.getPropertyValue('--nb-workspace-main-h')).toBe(
    '602px',
  );
  act(() => root.unmount());
});
