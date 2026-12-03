// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient, type AuthClient } from '../../auth.js';
import { SetupPage } from './SetupPage.js';

const token = 'T'.repeat(32);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const verify = vi.fn();
const client = {
  restoreAdminSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  getAdminIdentity: () => null,
  adminFetch: vi.fn(),
  emailCode: { requestEmailCode: vi.fn(), verifyEmailCode: verify },
} satisfies AuthClient;
const config = (value: unknown) =>
  vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(value), { status: 200 }));
const setValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.localStorage.setItem('nennbox.auth.locale', 'de');
  configureAuthClient(client);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  configureAuthClient(null);
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
});

describe('first-start setup page', () => {
  it('takes the token from the fragment, removes it from the URL and passes it with the code', async () => {
    vi.stubGlobal('fetch', config({ setup: true }));
    window.history.replaceState(null, '', `/setup#token=${token}`);
    verify.mockResolvedValue('invalid'); // jsdom cannot navigate
    await act(async () => root.render(<SetupPage />));
    expect(window.location.hash).toBe('');
    expect(container.textContent).toContain('Ersteinrichtung');
    expect(container.querySelector('input[name=email]')).toBeTruthy();
    client.emailCode.requestEmailCode.mockResolvedValue(undefined);
    await act(async () =>
      setValue(container.querySelector('input[name=email]')!, 'a@example.test'),
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((b) => b.textContent === 'Weiter')!
        .click(),
    );
    await act(async () =>
      setValue(container.querySelector('input[name=code]')!, '123456'),
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((b) => b.textContent === 'Anmelden')!
        .click(),
    );
    expect(verify).toHaveBeenCalledWith('a@example.test', '123456', token);
  });

  it.each([32, 200])(
    'accepts a %i-character URL-safe token entered manually',
    async (length) => {
      vi.stubGlobal('fetch', config({ setup: true }));
      await act(async () => root.render(<SetupPage />));
      const value = 'aZ09_-'.repeat(34).slice(0, length);
      await act(async () =>
        setValue(container.querySelector('input[name=setup-token]')!, value),
      );
      await act(async () =>
        container
          .querySelector('button[type=submit]')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      );
      expect(container.querySelector('input[name=email]')).toBeTruthy();
    },
  );

  it.each([
    'S'.repeat(31),
    'S'.repeat(201),
    'S'.repeat(32) + '+/=',
    'S'.repeat(32) + ' ',
    'S'.repeat(32) + '\n',
    'S'.repeat(32) + 'ä',
  ])(
    'rejects a fragment token outside the configured contract (%#)',
    async (value) => {
      vi.stubGlobal('fetch', config({ setup: true }));
      window.history.replaceState(
        null,
        '',
        `/setup#token=${encodeURIComponent(value)}`,
      );
      await act(async () => root.render(<SetupPage />));
      expect(window.location.hash).toBe('');
      expect(container.querySelector('input[name=setup-token]')).toBeTruthy();
      expect(container.querySelector('input[name=email]')).toBeNull();
    },
  );

  it('asks for the code when there is no fragment and hides setup once closed', async () => {
    vi.stubGlobal('fetch', config({ setup: true }));
    await act(async () => root.render(<SetupPage />));
    expect(container.querySelector('input[name=setup-token]')).toBeTruthy();
    await act(async () => root.render(<div />));
    vi.stubGlobal('fetch', config({}));
    await act(async () => root.render(<SetupPage />));
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'nicht (mehr) verfügbar',
    );
  });
});
