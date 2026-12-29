// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Registration } from './Registration.js';
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});
const mount = () =>
  root.render(
    <Registration
      organizationId="organization"
      eventSlug="private-looking-slug"
      defaultLocale="de"
    />,
  );
it('reserves the form layout while loading and never invents event information', async () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  await act(async () => mount());
  expect(host.querySelector('.nb-reg.is-surface')).not.toBeNull();
  expect(host.querySelector('.nb-skeleton-form')).not.toBeNull();
  expect(host.querySelector('[role=progressbar]')).toBeNull();
  expect(host.querySelector('nav')).toBeNull();
  expect(host.textContent).not.toContain('private-looking-slug');
  expect(host.textContent).not.toContain('nicht verfügbar');
});
it('distinguishes missing forms from network failure and retries only the form GET', async () => {
  fetchMock
    .mockResolvedValueOnce(new Response('{}', { status: 404 }))
    .mockRejectedValueOnce(new Error('secret backend exception'));
  await act(async () => mount());
  expect(host.querySelector('h1')?.textContent).toBe(
    'Formular nicht verfügbar',
  );
  expect(host.textContent).toContain('Bitte prüfe den Link');
  expect(host.textContent).not.toContain('private-looking-slug');
  const retry = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === 'Erneut versuchen',
  )!;
  await act(async () => retry.click());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(
    fetchMock.mock.calls.every(([, options]) => options?.method === undefined),
  ).toBe(true);
  expect(host.textContent).toContain('Deine Nennung wurde nicht abgesendet');
  expect(host.textContent).not.toContain('secret backend exception');
});
