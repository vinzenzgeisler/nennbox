import {
  startAuthentication,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';

async function post(path: string, body: unknown) {
  const response = await fetch('/auth/step-up/' + path, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('step-up-failed');
  return response;
}

export async function requestStepUpEmail(locale: 'de' | 'en') {
  await post('email-code/request', { locale });
}
export async function redeemStepUpEmail(code: string) {
  await post('email-code/redeem', { code });
}
export async function confirmStepUpPasskey() {
  const { options, challengeToken } = (await (
    await post('passkey/options', {})
  ).json()) as {
    options: PublicKeyCredentialRequestOptionsJSON;
    challengeToken: string;
  };
  const response = await startAuthentication({ optionsJSON: options });
  await post('passkey/verify', { challengeToken, response });
}

export function requiresStepUp(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'reauthentication_required' ||
      error.cause === 'reauthentication_required' ||
      (error as Error & { code?: string }).code === 'reauthentication_required')
  );
}
