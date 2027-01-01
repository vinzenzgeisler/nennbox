import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  passwordConfigured,
  passwordLengthValid,
  PasswordRequestError,
  resetPassword,
  setPassword,
  signInWithPassword,
} from './passwords.js';

afterEach(() => vi.unstubAllGlobals());
const mockResponse = (status: number, body?: unknown) => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};

describe('password transport', () => {
  it('passes a short-device choice without changing the password', async () => {
    const fetcher = mockResponse(204);
    await signInWithPassword('short486@example.test', ' unchanged ', false);
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({
      email: 'short486@example.test',
      password: ' unchanged ',
      rememberMe: false,
    });
  });
  it('reads configured status without caching or cross-origin credentials', async () => {
    const fetcher = mockResponse(200, { configured: true });
    expect(await passwordConfigured()).toBe(true);
    expect(fetcher).toHaveBeenCalledWith('/auth/password', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
  });
  it.each([
    [
      '/auth/password/sign-in',
      () => signInWithPassword('a@example.test', ' unchanged '),
      { email: 'a@example.test', password: ' unchanged ', rememberMe: true },
    ],
    [
      '/auth/password',
      () => setPassword('a long unique phrase'),
      { password: 'a long unique phrase' },
    ],
    [
      '/auth/password/reset',
      () => resetPassword('a@example.test', '123456', 'new long phrase'),
      { email: 'a@example.test', code: '123456', password: 'new long phrase' },
    ],
  ] as const)('posts JSON to %s', async (path, task, body) => {
    const fetcher = mockResponse(204);
    await task();
    expect(fetcher).toHaveBeenCalledWith(path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  });
  it.each([
    [401, 'invalid_credentials'],
    [401, 'invalid_code'],
    [400, 'weak_password'],
    [403, 'reauthentication_required'],
  ] as const)('recognizes %s %s', async (status, reason) => {
    mockResponse(status, { status: reason });
    await expect(setPassword('a long unique phrase')).rejects.toEqual(
      new PasswordRequestError(reason),
    );
  });
  it('does not expose unexpected response contents', async () => {
    mockResponse(503, { status: 'private server detail' });
    await expect(setPassword('a long unique phrase')).rejects.toEqual(
      new PasswordRequestError('unavailable'),
    );
  });
  it('handles non-JSON errors and network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('unavailable', { status: 500 })),
    );
    await expect(setPassword('a long unique phrase')).rejects.toEqual(
      new PasswordRequestError('unavailable'),
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(setPassword('a long unique phrase')).rejects.toThrow(
      'offline',
    );
  });
  it('matches server length limits, including Unicode code points', () => {
    expect(passwordLengthValid('12345678901234')).toBe(false);
    expect(passwordLengthValid('a'.repeat(15))).toBe(true);
    expect(passwordLengthValid('😀'.repeat(14))).toBe(false);
    expect(passwordLengthValid('😀'.repeat(15))).toBe(true);
    expect(passwordLengthValid('a'.repeat(1024))).toBe(true);
    expect(passwordLengthValid('a'.repeat(1025))).toBe(false);
  });
});
