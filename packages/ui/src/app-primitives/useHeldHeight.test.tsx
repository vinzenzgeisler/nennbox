// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { useHeldHeight } from './useHeldHeight.js';

beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());

function Probe() {
  const [ref, onClickCapture] = useHeldHeight<HTMLDivElement>('button');
  return (
    <div ref={ref} onClickCapture={onClickCapture} id="col">
      <button type="button">page</button>
    </div>
  );
}

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Probe />));
  const column = host.querySelector<HTMLElement>('#col')!;
  return { host, root, column };
}

describe('useHeldHeight teardown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('releases a running hold on unmount and leaves no timers behind', () => {
    const { host, root, column } = mount();
    act(() => host.querySelector('button')!.click());
    expect(column.style.minHeight).toBe('0px');
    act(() => root.unmount());
    expect(column.style.minHeight).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('still releases after the settle time while mounted', () => {
    const { host, root, column } = mount();
    act(() => host.querySelector('button')!.click());
    act(() => vi.advanceTimersByTime(300));
    expect(column.style.minHeight).toBe('');
    act(() => root.unmount());
  });
});
