// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailCodeSignIn } from './EmailCodeSignIn.js';
import { SignInFrame } from './SignInFrame.js';
import { signInCopy } from './signin-copy.js';

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const auth = {
  requestEmailCode: vi.fn().mockResolvedValue(undefined),
  verifyEmailCode: vi.fn(),
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const setValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const buttonByText = (text: string) =>
  [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(text),
  )!;
const render = (locale: 'de' | 'en', onAuthenticated = vi.fn()) =>
  act(async () =>
    root.render(
      <SignInFrame
        copy={signInCopy[locale]}
        locale={locale}
        onToggleLocale={() => undefined}
      >
        <EmailCodeSignIn
          auth={auth}
          copy={signInCopy[locale]}
          locale={locale}
          onAuthenticated={onAuthenticated}
        />
      </SignInFrame>,
    ),
  );

describe('email-code sign-in screen', () => {
  it.each([true, false])(
    'sets the phone style scope only for compact touch: %s',
    async (matches) => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      await render('de');
      expect(
        container.querySelector('.nb-signin')!.hasAttribute('data-compact'),
      ).toBe(matches);
    },
  );
  it.each([true, false])(
    'signs in with an email code and device choice %s',
    async (rememberMe) => {
      const done = vi.fn();
      auth.verifyEmailCode.mockResolvedValue('authenticated');
      await render('de', done);
      expect(
        container.querySelector<HTMLInputElement>('input[name=rememberMe]')!
          .checked,
      ).toBe(true);
      if (!rememberMe)
        await act(async () =>
          container
            .querySelector<HTMLInputElement>('input[name=rememberMe]')!
            .click(),
        );
      expect(container.textContent).toContain('Anmelden');
      expect(container.textContent).toContain('E-Mail-Adresse');
      expect(container.querySelector('a')?.getAttribute('href')).toBe(
        '/registration/resume',
      );
      await act(async () =>
        setValue(
          container.querySelector('input[name=email]')!,
          'anna@example.test',
        ),
      );
      await act(async () => buttonByText('Weiter').click());
      expect(auth.requestEmailCode).toHaveBeenCalledWith(
        'anna@example.test',
        'de',
      );
      expect(container.textContent).toContain('Code eingeben');
      expect(
        container.querySelector<HTMLInputElement>('input[name=rememberMe]')!
          .checked,
      ).toBe(rememberMe);
      const code =
        container.querySelector<HTMLInputElement>('input[name=code]')!;
      expect(code.inputMode).toBe('numeric');
      expect(code.autocomplete).toBe('one-time-code');
      await act(async () =>
        setValue(container.querySelector('input[name=code]')!, '12ab34 56'),
      );
      expect(
        (container.querySelector('input[name=code]') as HTMLInputElement).value,
      ).toBe('123456');
      await act(async () => buttonByText('Anmelden').click());
      expect(auth.verifyEmailCode).toHaveBeenCalledWith(
        'anna@example.test',
        '123456',
        undefined,
        rememberMe,
      );
      expect(done).toHaveBeenCalled();
    },
  );

  it('shows one wrong-code message and offers resend and another address', async () => {
    auth.verifyEmailCode.mockResolvedValue('invalid');
    await render('en');
    expect(container.textContent).toContain('Email address');
    await act(async () =>
      setValue(container.querySelector('input[name=email]')!, 'a@example.test'),
    );
    await act(async () => buttonByText('Continue').click());
    await act(async () =>
      setValue(container.querySelector('input[name=code]')!, '000000'),
    );
    await act(async () => buttonByText('Sign in').click());
    expect(container.textContent).toContain('wrong or has expired');
    await act(async () => buttonByText('Send a new code').click());
    expect(auth.requestEmailCode).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('new code is on its way');
    expect(buttonByText('Use another address')).toBeTruthy();
  });

  it('reports a failed request without claiming anything about the account', async () => {
    auth.requestEmailCode.mockRejectedValueOnce(new Error('x'));
    await render('de');
    await act(async () =>
      setValue(container.querySelector('input[name=email]')!, 'a@example.test'),
    );
    await act(async () => buttonByText('Weiter').click());
    expect(container.textContent).toContain('nicht geklappt');
    expect(container.textContent).not.toContain('Code eingeben');
  });
});
