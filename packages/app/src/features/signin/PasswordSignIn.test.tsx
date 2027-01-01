// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PasswordSignIn } from './PasswordSignIn.js';
import {
  PasswordRequestError,
  resetPassword,
  signInWithPassword,
} from '../../passwords.js';

vi.mock('../../passwords.js', async (original) => ({
  ...(await original<typeof import('../../passwords.js')>()),
  signInWithPassword: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock('./PreviewMail.js', () => ({ PreviewMailHint: () => null }));
const auth = { requestEmailCode: vi.fn(), verifyEmailCode: vi.fn() };
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const done = vi.fn();
const back = vi.fn();
const button = (text: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text,
  )!;
const input = (name: string) =>
  host.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
async function fill(name: string, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input(name), value);
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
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
      <PasswordSignIn
        auth={auth}
        locale={locale}
        initialEmail="anna@example.test"
        onBack={back}
        onAuthenticated={done}
      />,
    ),
  );
}
async function resetForm() {
  await render();
  await act(async () => button('Passwort vergessen?').click());
  await submit();
  await fill('code', '123456');
  await fill('password', 'a sufficiently long phrase');
  await fill('confirm', 'a sufficiently long phrase');
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  auth.requestEmailCode.mockResolvedValue('preview-ticket');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('password sign-in', () => {
  it('uses password-manager fields and keeps exactly one primary action', async () => {
    await render();
    expect(input('email').autocomplete).toBe('username');
    expect(input('password').autocomplete).toBe('current-password');
    expect(input('password').type).toBe('password');
    expect(host.querySelectorAll('.nb-primary')).toHaveLength(1);
    await act(async () => button('Mit E-Mail-Code anmelden').click());
    expect(back).toHaveBeenCalledOnce();
  });
  it('validates missing credentials and malformed email without API requests', async () => {
    await render();
    await submit();
    expect(host.textContent).toContain('Gib dein Passwort ein.');
    await fill('email', 'not-an-email');
    await fill('password', 'anything');
    await submit();
    expect(host.textContent).toContain('gültige E-Mail-Adresse');
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
  it('shows a uniform wrong-password message and clears the secret', async () => {
    vi.mocked(signInWithPassword).mockRejectedValue(
      new PasswordRequestError('invalid_credentials'),
    );
    await render();
    await fill('password', 'incorrect');
    await submit();
    expect(host.querySelector('[role=alert]')?.textContent).toBe(
      'E-Mail-Adresse oder Passwort stimmt nicht.',
    );
    expect(input('password').value).toBe('');
    expect(done).not.toHaveBeenCalled();
  });
  it('handles network errors without exposing response details', async () => {
    vi.mocked(signInWithPassword).mockRejectedValue(
      new Error('private server detail'),
    );
    await render('en');
    await fill('password', 'anything');
    await submit();
    expect(host.textContent).toContain('That did not work.');
    expect(host.textContent).not.toContain('private server detail');
  });
  it.each([true, false])(
    'signs in once with device choice %s and preserves the exact password',
    async (rememberMe) => {
      await render();
      expect(
        host.querySelector<HTMLInputElement>('input[name=rememberMe]')!.checked,
      ).toBe(true);
      if (!rememberMe)
        await act(async () =>
          host
            .querySelector<HTMLInputElement>('input[name=rememberMe]')!
            .click(),
        );
      await fill('email', ' anna@example.test ');
      await fill('password', '  a long phrase  ');
      await submit();
      expect(signInWithPassword).toHaveBeenCalledWith(
        'anna@example.test',
        '  a long phrase  ',
        rememberMe,
      );
      expect(done).toHaveBeenCalledExactlyOnceWith('anna@example.test');
    },
  );
  it('blocks duplicate submissions while the request is pending', async () => {
    let finish!: () => void;
    vi.mocked(signInWithPassword).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await fill('password', 'a phrase');
    await submit();
    await submit();
    expect(signInWithPassword).toHaveBeenCalledOnce();
    await act(async () => finish());
  });
});

describe('password reset', () => {
  it('requests the existing email code and completes with a device sign-out notice', async () => {
    await resetForm();
    expect(auth.requestEmailCode).toHaveBeenCalledWith(
      'anna@example.test',
      'de',
    );
    expect(auth.verifyEmailCode).not.toHaveBeenCalled();
    const password = host.querySelector<HTMLInputElement>(
      'input[name=password]',
    )!;
    expect(password.getAttribute('aria-label')).toBe('Neues Passwort');
    expect(
      host.querySelector(
        '[id="' + password.getAttribute('aria-describedby') + '"]',
      )?.textContent,
    ).toContain('Verwende mindestens 15 Zeichen');
    await submit();
    expect(resetPassword).toHaveBeenCalledWith(
      'anna@example.test',
      '123456',
      'a sufficiently long phrase',
    );
    expect(host.textContent).toContain(
      'Alle anderen Geräte wurden abgemeldet.',
    );
    expect(host.querySelector('input[type=password]')).toBeNull();
    expect(done).not.toHaveBeenCalled();
    await act(async () => button('Weiter zur Anwendung').click());
    expect(done).toHaveBeenCalledExactlyOnceWith('anna@example.test');
  });
  it('rejects short passwords, mismatches and invalid codes before sending', async () => {
    await resetForm();
    await fill('password', 'short');
    await fill('confirm', 'short');
    await submit();
    expect(host.textContent).toContain('15 bis 1024 Zeichen');
    await fill('password', 'a sufficiently long phrase');
    await submit();
    expect(host.textContent).toContain('stimmen nicht überein');
    await fill('confirm', 'a sufficiently long phrase');
    await fill('code', '12ab');
    await submit();
    expect(host.textContent).toContain('Code stimmt nicht');
    expect(resetPassword).not.toHaveBeenCalled();
  });
  it.each(['invalid_code', 'weak_password'] as const)(
    'handles %s without authenticating',
    async (status) => {
      vi.mocked(resetPassword).mockRejectedValue(
        new PasswordRequestError(status),
      );
      await resetForm();
      await submit();
      expect(host.querySelector('[role=alert]')).not.toBeNull();
      expect(done).not.toHaveBeenCalled();
    },
  );
  it('supports resend and reports mail transport failure honestly', async () => {
    await resetForm();
    await act(async () => button('Neuen Code senden').click());
    expect(auth.requestEmailCode).toHaveBeenCalledTimes(2);
    expect(input('code').value).toBe('');
    auth.requestEmailCode.mockRejectedValueOnce(new Error('offline'));
    await act(async () => button('Neuen Code senden').click());
    expect(host.textContent).toContain('nicht geklappt');
  });
});
