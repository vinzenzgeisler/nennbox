// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { adminFetch, restoreAdminSession } from '../../auth.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { AccountProfile } from './AccountProfile.js';
vi.mock('../../auth.js', () => ({
  adminFetch: vi.fn(),
  restoreAdminSession: vi.fn(),
}));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(adminFetch).mockResolvedValue(
    new Response(JSON.stringify({ displayName: 'Alex', locale: 'de' })),
  );
  vi.mocked(restoreAdminSession).mockResolvedValue('ready');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
async function submit() {
  await act(async () => {
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}
it('loads own details and saves the language, refreshes identity and notifies the shell', async () => {
  const onSaved = vi.fn();
  await act(async () =>
    root.render(<AccountProfile locale="de" onSaved={onSaved} />),
  );
  expect(host.querySelector('input')!.value).toBe('Alex');
  expect(
    host.querySelector('.nb-app-view .nb-app-section-card h2')?.textContent,
  ).toBe('Persönliche Angaben');
  expect(
    host.querySelector('button[type="submit"]')?.closest('.nb-app-actions'),
  ).not.toBeNull();
  await act(async () => {
    const select = host.querySelector('select')!;
    select.value = 'en';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response(JSON.stringify({ displayName: 'Alex', locale: 'en' })),
  );
  await submit();
  expect(adminFetch).toHaveBeenLastCalledWith(
    '/auth/profile',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ displayName: 'Alex', locale: 'en' }),
    }),
  );
  expect(detectAuthLocale()).toBe('en');
  expect(restoreAdminSession).toHaveBeenCalledOnce();
  expect(onSaved).toHaveBeenCalledWith({ displayName: 'Alex', locale: 'en' });
  expect(host.textContent).toContain('Details saved.');
});
it('keeps unsaved details and locale unchanged after a failed save', async () => {
  const onSaved = vi.fn();
  localStorage.setItem('nennbox.auth.locale', 'de');
  await act(async () =>
    root.render(<AccountProfile locale="de" onSaved={onSaved} />),
  );
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response('', { status: 503 }),
  );
  await submit();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(host.querySelector('input')!.value).toBe('Alex');
  expect(detectAuthLocale()).toBe('de');
  expect(onSaved).not.toHaveBeenCalled();
  expect(restoreAdminSession).not.toHaveBeenCalled();
});
it('allows retrying a failed load without exposing an empty editable form', async () => {
  vi.mocked(adminFetch).mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<AccountProfile locale="en" />));
  expect(host.querySelector('form')).toBeNull();
  await act(async () => host.querySelector('button')!.click());
  expect(host.querySelector('input')!.value).toBe('Alex');
});
