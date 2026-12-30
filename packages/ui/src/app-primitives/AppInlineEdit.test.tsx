// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AppInlineEdit } from './AppInlineEdit.js';
beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.unstubAllGlobals();
});
function mount(
  editable = true,
  onSave = vi.fn(
    async (
      _value: string,
    ): Promise<{ ok: true } | { ok: false; message: string }> => {
      void _value;
      return { ok: true };
    },
  ),
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <AppInlineEdit
        label="Number"
        display="42"
        value="42"
        editable={editable}
        editLabel="Edit number"
        saveLabel="Save"
        cancelLabel="Cancel"
        onSave={onSave}
      />,
    ),
  );
  return onSave;
}
function open() {
  act(() => host.querySelector('button')!.click());
}
it('edits in place, focuses the field and cancels without saving', () => {
  const save = mount();
  open();
  expect(host.querySelector('input')!.value).toBe('42');
  expect(document.activeElement).toBe(host.querySelector('input'));
  act(() =>
    host
      .querySelector('button[aria-label="Cancel"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true })),
  );
  expect(host.querySelector('input')).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(host.querySelector('button'));
});
it('Escape cancels and form submission (Enter) saves', async () => {
  const save = mount();
  open();
  act(() =>
    host
      .querySelector('input')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
  );
  expect(host.querySelector('input')).toBeNull();
  expect(save).not.toHaveBeenCalled();
  open();
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(save).toHaveBeenCalledWith('42');
  expect(host.querySelector('input')).toBeNull();
});
it('keeps failures at the field and preserves the draft', async () => {
  mount(
    true,
    vi.fn(async () => ({ ok: false as const, message: 'Number taken' })),
  );
  open();
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(host.querySelector('[role=alert]')!.textContent).toBe('Number taken');
  const input = host.querySelector('input')!;
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')).toBe(
    host.querySelector('[role=alert]')!.id,
  );
  expect(input.value).toBe('42');
});
it('renders only text without edit permission', () => {
  mount(false);
  expect(host.textContent).toBe('42');
  expect(host.querySelector('button')).toBeNull();
});

it('opens and scrolls the focused field for new external requests, including after cancellation', () => {
  mount();
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const render = (request: number) =>
    act(() =>
      root.render(
        <AppInlineEdit
          label="Number"
          display="42"
          value="42"
          request={request}
          editLabel="Edit"
          saveLabel="Save"
          cancelLabel="Cancel"
          onSave={async () => ({ ok: true })}
        >
          {(value) => <span>Draft: {value}</span>}
        </AppInlineEdit>,
      ),
    );
  render(1);
  expect(document.activeElement).toBe(host.querySelector('input'));
  expect(scroll).toHaveBeenCalled();
  expect(host.textContent).toContain('Draft: 42');
  act(() =>
    host
      .querySelector('input')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
  );
  render(1);
  expect(host.querySelector('input')).toBeNull();
  render(2);
  expect(document.activeElement).toBe(host.querySelector('input'));
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});
