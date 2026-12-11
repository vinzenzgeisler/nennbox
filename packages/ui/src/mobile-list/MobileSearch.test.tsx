// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { MobileSearch } from './MobileSearch.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

it('is a named search with a clear button and trailing actions', () => {
  const onChange = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <MobileSearch
        value="Müller"
        onChange={onChange}
        label="Suche"
        placeholder="Name"
        clearLabel="Leeren"
        actions={<button type="button">Filter</button>}
      />,
    ),
  );
  expect(host.querySelector('[role="search"]')).not.toBeNull();
  expect(host.querySelector('input')!.value).toBe('Müller');
  expect(host.textContent).toContain('Filter');
  act(() =>
    host.querySelector<HTMLButtonElement>('[aria-label="Leeren"]')!.click(),
  );
  expect(onChange).toHaveBeenCalledWith('');
});
