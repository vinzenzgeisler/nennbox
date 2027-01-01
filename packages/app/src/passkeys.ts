import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
} from '@simplewebauthn/browser';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';

export interface PasskeySummary {
  id: string;
  name: string;
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StaffSessionSummary {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export const passkeysSupported = (): boolean => browserSupportsWebAuthn();
export const passkeysAutofillSupported = (): Promise<boolean> =>
  browserSupportsWebAuthnAutofill();
export const cancelPasskeyCeremony = (): void =>
  WebAuthnAbortService.cancelCeremony();

async function json<T>(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const error = new Error(`passkey-request-failed:${response.status}`);
    const data = (await response.json().catch(() => null)) as {
      status?: string;
    } | null;
    error.cause =
      data?.status === 'reauthentication_required'
        ? data.status
        : response.status;
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function ceremony(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function requestPasskeySignIn(
  useBrowserAutofill = false,
  canStart?: () => boolean,
  rememberMe: boolean | (() => boolean) = true,
): Promise<boolean> {
  const { options, challengeToken } = await json<{
    options: PublicKeyCredentialRequestOptionsJSON;
    challengeToken: string;
  }>('/auth/passkeys/authenticate/options', 'POST', {});
  // An explicit button click may have started while options were in flight.
  if (canStart && !canStart()) return false;
  const response: AuthenticationResponseJSON = await startAuthentication({
    optionsJSON: options,
    useBrowserAutofill,
    verifyBrowserAutofillInput: false,
  });
  const verified = await ceremony('/auth/passkeys/authenticate/verify', {
    challengeToken,
    response,
    rememberMe: typeof rememberMe === 'function' ? rememberMe() : rememberMe,
  });
  if (verified.status === 204) return true;
  if (verified.status === 401) return false;
  throw new Error('passkey-signin-failed');
}

export async function listPasskeys(): Promise<PasskeySummary[]> {
  const data = await json<{ passkeys: PasskeySummary[] }>('/auth/passkeys');
  return data.passkeys;
}

export async function registerPasskey(name: string): Promise<void> {
  const { options, challengeToken } = await json<{
    options: PublicKeyCredentialCreationOptionsJSON;
    challengeToken: string;
  }>('/auth/passkeys/register/options', 'POST', {});
  const response: RegistrationResponseJSON = await startRegistration({
    optionsJSON: options,
  });
  await json('/auth/passkeys/register/verify', 'POST', {
    challengeToken,
    response,
    name,
  });
}

export async function renamePasskey(id: string, name: string): Promise<void> {
  await json(`/auth/passkeys/${encodeURIComponent(id)}`, 'PATCH', { name });
}

export async function removePasskey(id: string): Promise<void> {
  await json(`/auth/passkeys/${encodeURIComponent(id)}`, 'DELETE');
}

export async function listStaffSessions(
  locale: 'de' | 'en',
): Promise<StaffSessionSummary[]> {
  const data = await json<{ sessions: StaffSessionSummary[] }>(
    `/auth/sessions?locale=${locale}`,
  );
  return data.sessions;
}

export async function revokeStaffSession(id: string): Promise<void> {
  await json(`/auth/sessions/${encodeURIComponent(id)}`, 'DELETE');
}

export async function revokeOtherStaffSessions(): Promise<void> {
  await json('/auth/sessions/revoke-others', 'POST', {});
}
