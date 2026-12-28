// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PasswordSettings } from './PasswordSettings.js';
import {
  PasswordRequestError,
  passwordConfigured,
  setPassword,
} from '../../passwords.js';

vi.mock('../../passwords.js', async (original) => ({
  ...(await original<typeof import('../../passwords.js')>()),
  passwordConfigured: vi.fn(),
  setPassword: vi.fn(),
}));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const verify = vi.fn<() => Promise<boolean>>();
const button = (text: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text,
  )!;
async function fill(name: string, value: string) {
  await act(async () => {
    const input = host.querySelector<HTMLInputElement>(
      'input[name="' + name + '"]',
    )!;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const submit = () =>
  act(async () => {
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
async function render(locale: 'de' | 'en' = 'de') {
  await act(async () =>
    root.render(
      <PasswordSettings locale={locale} onReauthenticationRequired={verify} />,
    ),
  );
}
async function fillPassword() {
  await fill('password', 'a sufficiently long phrase');
  await fill('confirm', 'a sufficiently long phrase');
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  vi.mocked(passwordConfigured).mockResolvedValue(false);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('PasswordSettings', () => {
  it('offers an existing passkey for inline proof without email or password replay', async () => {
    vi.mocked(setPassword).mockRejectedValueOnce(
      new PasswordRequestError('reauthentication_required'),
    );
    await act(async () => root.render(<PasswordSettings passkeyAvailable />));
    await fillPassword();
    await submit();
    expect(button('Mit vorhandenem Passkey bestätigen')).toBeTruthy();
    expect(setPassword).toHaveBeenCalledOnce();
    expect(
      [...host.querySelectorAll('input')].every((item) => item.value === ''),
    ).toBe(true);
  });
  it('offers the reusable inline step-up when no callback is supplied', async () => {
    vi.mocked(setPassword).mockRejectedValueOnce(
      new PasswordRequestError('reauthentication_required'),
    );
    await act(async () => root.render(<PasswordSettings />));
    await fillPassword();
    await submit();
    expect(button('Code per E-Mail senden')).toBeTruthy();
    expect(button('Abbrechen')).toBeTruthy();
    expect(button('Passwort festlegen').disabled).toBe(true);
    await act(async () => button('Abbrechen').click());
    expect(button('Code per E-Mail senden')).toBeUndefined();
    expect(setPassword).toHaveBeenCalledOnce();
  });

  it('loads status, saves a password and clears both secret inputs', async () => {
    await render();
    expect(host.textContent).toContain('Noch kein Passwort eingerichtet.');
    expect(host.querySelector('.nb-app-section-card')).not.toBeNull();
    expect(
      host.querySelector('button[type="submit"]')?.closest('.nb-app-actions'),
    ).not.toBeNull();
    expect(host.querySelector('input')?.autocomplete).toBe('new-password');
    await fillPassword();
    await submit();
    expect(setPassword).toHaveBeenCalledExactlyOnceWith(
      'a sufficiently long phrase',
    );
    expect(host.textContent).toContain('Passwort gespeichert.');
    expect(button('Passwort ändern')).toBeTruthy();
    expect(
      [...host.querySelectorAll('input')].every((item) => item.value === ''),
    ).toBe(true);
    expect(host.querySelector('.nb-app-btn-primary')).toBeNull();
  });
  it('renders configured accounts in English', async () => {
    vi.mocked(passwordConfigured).mockResolvedValue(true);
    await render('en');
    expect(host.textContent).toContain('A password is set up.');
    expect(button('Change password')).toBeTruthy();
  });
  it('validates length and confirmation without sending passwords', async () => {
    await render();
    await fill('password', 'short');
    await fill('confirm', 'short');
    await submit();
    expect(host.textContent).toContain('15 bis 1024 Zeichen');
    await fill('password', 'a sufficiently long phrase');
    await submit();
    expect(host.textContent).toContain('stimmen nicht überein');
    expect(setPassword).not.toHaveBeenCalled();
  });
  it('requires explicit successful step-up and never replays the password automatically', async () => {
    vi.mocked(setPassword).mockRejectedValueOnce(
      new PasswordRequestError('reauthentication_required'),
    );
    verify.mockResolvedValue(true);
    await render();
    await fillPassword();
    await submit();
    expect(host.textContent).toContain('Bestätige deine Identität');
    expect(
      [...host.querySelectorAll('input')].every((item) => item.value === ''),
    ).toBe(true);
    await act(async () => button('Identität bestätigen').click());
    expect(verify).toHaveBeenCalledOnce();
    expect(setPassword).toHaveBeenCalledOnce();
    await fillPassword();
    await submit();
    expect(host.textContent).toContain('Passwort gespeichert.');
    expect(setPassword).toHaveBeenCalledTimes(2);
  });
  it('keeps save blocked when step-up is cancelled', async () => {
    vi.mocked(setPassword).mockRejectedValueOnce(
      new PasswordRequestError('reauthentication_required'),
    );
    verify.mockResolvedValue(false);
    await render();
    await fillPassword();
    await submit();
    await act(async () => button('Identität bestätigen').click());
    expect(button('Passwort festlegen').disabled).toBe(true);
  });
  it.each(['weak_password', 'unavailable'] as const)(
    'reports %s without claiming success',
    async (status) => {
      vi.mocked(setPassword).mockRejectedValueOnce(
        new PasswordRequestError(status),
      );
      await render();
      await fillPassword();
      await submit();
      expect(host.querySelector('[role=alert]')).not.toBeNull();
      expect(host.textContent).not.toContain('Passwort gespeichert.');
    },
  );
  it('can retry loading after a transport error', async () => {
    vi.mocked(passwordConfigured).mockRejectedValueOnce(new Error('offline'));
    await render();
    expect(host.querySelector('form')).toBeNull();
    await act(async () => button('Erneut laden').click());
    expect(passwordConfigured).toHaveBeenCalledTimes(2);
    expect(host.querySelector('form')).not.toBeNull();
  });
});
