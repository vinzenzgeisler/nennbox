// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DataTable } from './DataTable.js';
import { DataTableColumnMenu } from './DataTableColumnMenu.js';

let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('opens directly, exposes radio choices, shows the active value and resets it', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const sort = vi.fn();
  function Harness() {
    const [value, onChange] = useState('');
    return (
      <DataTable
        headers={['Class']}
        headerCells={[
          <DataTableColumnMenu
            key="class"
            label="Class"
            resetLabel="Reset"
            onReset={() => onChange('')}
            groups={[
              {
                label: 'Class',
                value,
                onChange,
                options: [
                  { value: '', label: 'All' },
                  { value: 'a', label: 'A' },
                ],
              },
            ]}
            actions={[{ label: 'Sort ascending', onSelect: sort }]}
          />,
        ]}
      >
        <tr>
          <td>Row</td>
        </tr>
      </DataTable>
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
  const trigger = host.querySelector('summary')!;
  const details = host.querySelector('details')!;
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find(
      (item) => item.textContent === text,
    )!;
  act(() => trigger.click());
  expect(details.open).toBe(true);
  act(() => button('A').click());
  expect(details.open).toBe(false);
  expect(trigger.querySelector('small')?.textContent).toBe('A');
  expect(host.querySelector('[aria-checked=true]')?.textContent).toBe('A✓');
  expect(document.activeElement).toBe(trigger);
  act(() =>
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    ),
  );
  expect(details.open).toBe(true);
  expect(document.activeElement?.textContent).toBe('All');
  act(() => button('Sort ascending').click());
  expect(sort).toHaveBeenCalledOnce();
  act(() => trigger.click());
  act(() => button('Reset').click());
  expect(trigger.querySelector('small')).toBeNull();
  expect(host.querySelector('[aria-checked=true]')?.textContent).toBe('All✓');
});

it('positions text menus in the viewport and closes on Escape, outside scroll and resize', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <DataTableColumnMenu
        label="Class"
        resetLabel="Reset"
        actions={[{ label: 'Sort', onSelect: vi.fn() }]}
      />,
    ),
  );
  const trigger = host.querySelector('summary')!;
  const details = host.querySelector('details')!;
  const disclosure = host.querySelector<HTMLElement>('[role=menu]')!;
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
    left: 900,
    bottom: 100,
  } as DOMRect);
  Object.defineProperty(disclosure, 'offsetWidth', { value: 236 });
  const open = () =>
    act(() => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
  open();
  expect(disclosure.style.left).toBe(
    Math.max(0, Math.min(900, window.innerWidth - 236)) + 'px',
  );
  expect(disclosure.style.top).toBe('100px');
  expect(disclosure.style.maxHeight).toBe(window.innerHeight - 100 + 'px');
  act(() => disclosure.dispatchEvent(new Event('scroll')));
  expect(details.open).toBe(true);
  act(() => document.dispatchEvent(new Event('scroll')));
  expect(details.open).toBe(false);
  open();
  act(() => window.dispatchEvent(new Event('resize')));
  expect(details.open).toBe(false);
  open();
  act(() =>
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    ),
  );
  expect(details.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
});
