import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  registerPasskey,
  removePasskey,
  renamePasskey,
  requestPasskeySignIn,
  revokeStaffSession,
  revokeOtherStaffSessions,
} from './passkeys.js';

const webauthn = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
}));
vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => true,
  browserSupportsWebAuthnAutofill: vi.fn(),
  startAuthentication: webauthn.startAuthentication,
  startRegistration: vi.fn(),
  WebAuthnAbortService: { cancelCeremony: vi.fn() },
}));

afterEach(() => vi.unstubAllGlobals());
describe('security mutations', () => {
  it('preserves the server step-up requirement for the security view', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ status: 'reauthentication_required' }),
            { status: 403 },
          ),
        ),
    );
    await expect(registerPasskey('Laptop')).rejects.toMatchObject({
      cause: 'reauthentication_required',
    });
  });
  it('accepts empty successful responses for rename, removal and session revocation', async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', request);
    await renamePasskey('key', 'Laptop');
    await removePasskey('key');
    await revokeStaffSession('session');
    await revokeOtherStaffSessions();
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('does not hide unsuccessful revocations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );
    await expect(revokeOtherStaffSessions()).rejects.toThrow(
      'passkey-request-failed:403',
    );
  });
});

describe('passkey sign-in ceremony guard', () => {
  it('skips starting browser authentication when the caller is no longer active', async () => {
    const request = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          options: { challenge: 'abc', rpId: 'localhost' },
          challengeToken: 'token',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', request);
    await expect(requestPasskeySignIn(true, () => false)).resolves.toBe(false);
    expect(webauthn.startAuthentication).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'verifies the ceremony with current device choice %s',
    async (rememberMe) => {
      webauthn.startAuthentication.mockResolvedValue({ id: 'cred' });
      const request = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              options: { challenge: 'abc', rpId: 'localhost' },
              challengeToken: 'token',
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', request);
      let currentChoice = true;
      webauthn.startAuthentication.mockImplementationOnce(async () => {
        currentChoice = rememberMe;
        return { id: 'cred' };
      });
      await expect(
        requestPasskeySignIn(
          true,
          () => true,
          () => currentChoice,
        ),
      ).resolves.toBe(true);
      expect(webauthn.startAuthentication).toHaveBeenCalledWith({
        optionsJSON: { challenge: 'abc', rpId: 'localhost' },
        useBrowserAutofill: true,
        verifyBrowserAutofillInput: false,
      });
      const verifyInit = request.mock.calls[1]?.[1] as RequestInit;
      expect(JSON.parse(verifyInit.body as string)).toEqual({
        challengeToken: 'token',
        response: { id: 'cred' },
        rememberMe,
      });
    },
  );
});
