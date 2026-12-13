// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailCodeSignIn } from './EmailCodeSignIn.js';
import { signInCopy } from './signin-copy.js';

vi.mock('../../usePasskeyCapability.js', () => ({
  usePasskeyCapability: () => true,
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
  it('cancels pending conditional autofill before an explicit passkey sign-in', async () => {
    passkeys.passkeysAutofillSupported.mockResolvedValue(true);
    passkeys.requestPasskeySignIn.mockImplementation((autofill: boolean) =>
      autofill ? new Promise<boolean>(() => undefined) : true,
    );
    const onPasskey = vi.fn();
    await render(onPasskey);
    await act(async () => passkeyButton().click());
    expect(passkeys.cancelPasskeyCeremony).toHaveBeenCalled();
    expect(passkeys.requestPasskeySignIn).toHaveBeenLastCalledWith(false);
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
    expect(passkeys.requestPasskeySignIn).toHaveBeenCalledWith(false);
    await act(async () => resolveSupport(true));
    expect(passkeys.requestPasskeySignIn).toHaveBeenCalledTimes(1);
    await act(async () => finishExplicit(true));
    expect(onPasskey).toHaveBeenCalledTimes(1);
  });
});
