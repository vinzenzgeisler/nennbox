// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailCodeSignIn } from './EmailCodeSignIn.js';
import { signInCopy } from './signin-copy.js';

const capability = vi.hoisted(() => ({ enabled: true }));
vi.mock('../../usePasskeyCapability.js', () => ({
  usePasskeyCapability: () => capability.enabled,
}));

const passkeys = vi.hoisted(() => ({
  passkeysSupported: vi.fn(() => true),
  passkeysAutofillSupported: vi.fn<() => Promise<boolean>>(),
  cancelPasskeyCeremony: vi.fn(),
  requestPasskeySignIn: vi.fn(),
}));
vi.mock('../../passkeys.js', () => passkeys);

const auth = {
  requestEmailCode: vi.fn().mockResolvedValue(undefined),
  verifyEmailCode: vi.fn(),
};
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  capability.enabled = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (onPasskeyAuthenticated = vi.fn()) =>
  act(async () =>
    root.render(
      <EmailCodeSignIn
        auth={auth}
        copy={signInCopy.de}
        locale="de"
        onAuthenticated={vi.fn()}
        onPasskeyAuthenticated={onPasskeyAuthenticated}
      />,
    ),
  );
const passkeyButton = () =>
  [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Mit Passkey anmelden'),
  )!;

describe('EmailCodeSignIn passkey entry', () => {
  it('keeps the device choice when switching to passwords and back', async () => {
    passkeys.passkeysAutofillSupported.mockResolvedValue(false);
    await render();
    const choice = () =>
      container.querySelector<HTMLInputElement>('input[name=rememberMe]')!;
    expect(choice().checked).toBe(true);
    await act(async () => choice().click());
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Mit Passwort anmelden')!
        .click(),
    );
    expect(choice().checked).toBe(false);
    await act(async () => choice().click());
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Mit E-Mail-Code anmelden')!
        .click(),
    );
    expect(choice().checked).toBe(true);
  });
  it('uses the changed choice for explicit and already pending autofill sign-in', async () => {
    passkeys.passkeysAutofillSupported.mockResolvedValue(true);
    passkeys.requestPasskeySignIn.mockImplementation((autofill: boolean) =>
      autofill ? new Promise<boolean>(() => undefined) : true,
    );
    await render();
    const pendingChoice = passkeys.requestPasskeySignIn.mock
      .calls[0]![2] as () => boolean;
    expect(pendingChoice()).toBe(true);
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[name=rememberMe]')!
        .click(),
    );
    expect(pendingChoice()).toBe(false);
    await act(async () => passkeyButton().click());
    expect(passkeys.requestPasskeySignIn).toHaveBeenLastCalledWith(
      false,
      undefined,
      false,
    );
  });
  it('keeps the email code primary and cancels autofill when switching to passwords', async () => {
    passkeys.passkeysAutofillSupported.mockResolvedValue(false);
    await render();
    expect(container.querySelectorAll('.nb-primary')).toHaveLength(1);
    expect(container.querySelector('.nb-primary')?.textContent).toContain(
      'Weiter',
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Mit Passwort anmelden')!
        .click(),
    );
    expect(passkeys.cancelPasskeyCeremony).toHaveBeenCalled();
    expect(container.querySelector('input[type=password]')).toBeTruthy();
    expect(container.querySelectorAll('.nb-primary')).toHaveLength(1);
  });

  it.each([false, true])(
    'does not replace setup or invitation proof with passwords: %s',
    async (invitation) => {
      await act(async () =>
        root.render(
          <EmailCodeSignIn
            auth={auth}
            copy={signInCopy.de}
            locale="de"
            allowPasskey={invitation}
            title={
              invitation ? signInCopy.de.inviteTitle : signInCopy.de.setupTitle
            }
            onAuthenticated={vi.fn()}
          />,
        ),
      );
      expect(container.textContent).not.toContain('Mit Passwort anmelden');
      expect(container.querySelector('input[type=email]')).toBeTruthy();
    },
  );

  it('does not offer passkeys or autofill on an unsuitable canonical host', async () => {
    capability.enabled = false;
    await render();
    expect(passkeyButton()).toBeUndefined();
    expect(passkeys.passkeysAutofillSupported).not.toHaveBeenCalled();
    expect(passkeys.requestPasskeySignIn).not.toHaveBeenCalled();
    expect(container.querySelector('input[type=email]')).toBeTruthy();
  });
  it('cancels pending conditional autofill before an explicit passkey sign-in', async () => {
    passkeys.passkeysAutofillSupported.mockResolvedValue(true);
    passkeys.requestPasskeySignIn.mockImplementation((autofill: boolean) =>
      autofill ? new Promise<boolean>(() => undefined) : true,
    );
    const onPasskey = vi.fn();
    await render(onPasskey);
    await act(async () => passkeyButton().click());
    expect(passkeys.cancelPasskeyCeremony).toHaveBeenCalled();
    expect(passkeys.requestPasskeySignIn).toHaveBeenLastCalledWith(
      false,
      undefined,
      true,
    );
    expect(onPasskey).toHaveBeenCalledTimes(1);
  });

  it('skips conditional autofill when support resolves after an explicit click', async () => {
    let resolveSupport!: (available: boolean) => void;
    passkeys.passkeysAutofillSupported.mockReturnValue(
      new Promise((resolve) => {
        resolveSupport = resolve;
      }),
    );
    let finishExplicit!: (value: boolean) => void;
    passkeys.requestPasskeySignIn.mockImplementation((autofill: boolean) =>
      autofill
        ? Promise.resolve(false)
        : new Promise<boolean>((resolve) => {
            finishExplicit = resolve;
          }),
    );
    const onPasskey = vi.fn();
    await render(onPasskey);
    await act(async () => passkeyButton().click());
    expect(passkeys.requestPasskeySignIn).toHaveBeenCalledWith(
      false,
      undefined,
      true,
    );
    await act(async () => resolveSupport(true));
    expect(passkeys.requestPasskeySignIn).toHaveBeenCalledTimes(1);
    await act(async () => finishExplicit(true));
    expect(onPasskey).toHaveBeenCalledTimes(1);
  });
});
