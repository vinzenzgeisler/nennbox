/** Mirrors the server's length limits; common-password rejection stays server-side. */
export const passwordLengthValid = (value: string): boolean =>
  Array.from(value.normalize('NFC')).length >= 15 && value.length <= 1024;

export type PasswordFailure =
  | 'invalid_credentials'
  | 'invalid_code'
  | 'weak_password'
  | 'reauthentication_required';

export class PasswordRequestError extends Error {
  constructor(public readonly status: PasswordFailure | 'unavailable') {
    super(status);
  }
}

async function request(path: string, body?: unknown): Promise<Response> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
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
    const data = (await response.json().catch(() => null)) as {
      status?: string;
    } | null;
    const expected: Record<number, readonly string[]> = {
      400: ['weak_password'],
      401: ['invalid_credentials', 'invalid_code'],
      403: ['reauthentication_required'],
    };
    throw new PasswordRequestError(
      data?.status && expected[response.status]?.includes(data.status)
        ? (data.status as PasswordFailure)
        : 'unavailable',
    );
  }
  return response;
}

export async function passwordConfigured(): Promise<boolean> {
  const response = await request('/auth/password');
  const data = (await response.json()) as { configured: boolean };
  return data.configured;
}

export async function signInWithPassword(
  email: string,
  password: string,
  rememberMe = true,
): Promise<void> {
  await request('/auth/password/sign-in', { email, password, rememberMe });
}

export async function setPassword(password: string): Promise<void> {
  await request('/auth/password', { password });
}

export async function resetPassword(
  email: string,
  code: string,
  password: string,
): Promise<void> {
  await request('/auth/password/reset', { email, code, password });
}
