// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { SupportPage } from './SupportPage.js';
import { RuntimeHelp } from '../shell/RuntimeCapabilities.js';
import { HelpLinksSchema } from '@nennbox/contracts';
const cloudPage = (
  <RuntimeHelp.Provider
    value={{ deploymentMode: 'cloud', helpLinks: HelpLinksSchema.parse({}) }}
  >
    <SupportPage />
  </RuntimeHelp.Provider>
);
vi.mock('../../auth.js', () => ({
  adminFetch: (...args: unknown[]) =>
    fetch(...(args as Parameters<typeof fetch>)),
}));
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function render(enabled: boolean, status = 202) {
  const fetch = vi.fn(async (_input: unknown, init?: RequestInit) =>
    init?.method === 'POST'
      ? { status }
      : { ok: true, json: async () => ({ enabled }) },
  );
  vi.stubGlobal('fetch', fetch);
  await act(async () => root.render(cloudPage));
  return fetch;
}
async function fill() {
  for (const [selector, value, prototype] of [
    ['input', 'Help', HTMLInputElement.prototype],
    ['textarea', 'Something went wrong', HTMLTextAreaElement.prototype],
  ] as const) {
    const field = container.querySelector(selector)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(
        field,
        value,
      );
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}
async function submit() {
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
}
it('hides the form when support is disabled', async () => {
  await render(false);
  expect(container.textContent).toContain('nicht eingerichtet');
  expect(container.querySelector('form')).toBeNull();
});
it('submits only subject and message and confirms queueing', async () => {
  const fetch = await render(true);
  await fill();
  await submit();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toEqual({
    subject: 'Help',
    message: 'Something went wrong',
  });
  expect(container.textContent).toContain('zum Versand vorgemerkt');
  expect(container.querySelector('textarea')!.value).toBe('');
});
it.each([429, 503])('retains the draft on rejection %s', async (status) => {
  await render(true, status);
  await fill();
  await submit();
  expect(container.querySelector('textarea')!.value).toBe(
    'Something went wrong',
  );
  expect(container.textContent).toContain(
    status === 429 ? 'warte eine Minute' : 'Entwurf bleibt erhalten',
  );
});
it('validates empty input without sending', async () => {
  const fetch = await render(true);
  await submit();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain('Bitte gib einen Betreff');
});
it('fails closed if availability cannot be loaded', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error();
    }),
  );
  await act(async () => root.render(cloudPage));
  expect(container.querySelector('form')).toBeNull();
  expect(container.textContent).toContain('nicht geladen');
});
it('does not expose or fetch the support page in Community even if support is enabled', async () => {
  const fetch = vi.fn(async () => Response.json({ enabled: true }));
  vi.stubGlobal('fetch', fetch);
  await act(async () => root.render(<SupportPage />));
  expect(container.textContent).toBe('');
  expect(fetch).not.toHaveBeenCalled();
});
