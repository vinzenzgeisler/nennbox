// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionAuthClient } from './auth-session.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('built-in session auth client', () => {
  it.each([true, false])(
    'passes the device choice %s to code redemption and setup',
    async (rememberMe) => {
      const fetchMock = vi
        .fn()
        .mockImplementation(() => new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchMock);
      await sessionAuthClient.emailCode!.verifyEmailCode(
        'device486@example.test',
        '123456',
        undefined,
        rememberMe,
      );
      await sessionAuthClient.emailCode!.verifyEmailCode(
        'setup486@example.test',
        '654321',
        'setup-token',
        rememberMe,
      );
      expect(
        fetchMock.mock.calls.map(([path, init]) => [
          path,
          JSON.parse(init.body),
        ]),
      ).toEqual([
        [
          '/auth/email-code/redeem',
          { email: 'device486@example.test', code: '123456', rememberMe },
        ],
        [
          '/auth/setup',
          {
            token: 'setup-token',
            email: 'setup486@example.test',
            code: '654321',
            rememberMe,
          },
        ],
      ]);
    },
  );
  it('reports signed-out on 401 and never contacts the organization', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({}, 401));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sessionAuthClient.restoreAdminSession()).toBe('signed-out');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sessionAuthClient.getAdminIdentity()).toBeNull();
  });

  it('reads the role label of a member without recording a sign-in', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ name: 'Anna Beispiel' }))
      .mockResolvedValueOnce(json({ role: 'office' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sessionAuthClient.restoreAdminSession()).toBe('ready');
    expect(sessionAuthClient.getAdminIdentity()).toEqual({
      name: 'Anna Beispiel',
      role: 'Nennbüro',
    });
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/auth/identity',
      '/admin/session',
    ]);
  });

  it('distinguishes an account without any membership', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json({ name: 'Neu' }))
        .mockResolvedValueOnce(json({ error: 'Forbidden' }, 403)),
    );
    expect(await sessionAuthClient.restoreAdminSession()).toBe('no-access');
  });

  it('invitation restore proves identity only', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ name: 'Neu' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sessionAuthClient.restoreInvitationSession!()).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps credentials to cookies: no Authorization header, same-origin only', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', fetchMock);
    await sessionAuthClient.adminFetch('/admin/events');
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.credentials).toBe('same-origin');
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
  });

  it('maps code answers without distinguishing unknown accounts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ status: 'accepted' }, 202))
      .mockResolvedValueOnce(json({ status: 'invalid_code' }, 401))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ error: 'x' }, 503));
    vi.stubGlobal('fetch', fetchMock);
    const auth = sessionAuthClient.emailCode!;
    await expect(
      auth.requestEmailCode('a@example.test', 'de'),
    ).resolves.toBeUndefined();
    expect(
      JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string),
    ).toEqual({
      email: 'a@example.test',
      locale: 'de',
    });
    expect(await auth.verifyEmailCode('a@example.test', '000000')).toBe(
      'invalid',
    );
    expect(await auth.verifyEmailCode('a@example.test', '123456')).toBe(
      'authenticated',
    );
    await expect(
      auth.verifyEmailCode('a@example.test', '123456'),
    ).rejects.toThrow();
  });

  it('classifies invitation redemption failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json({}, 403))
        .mockResolvedValueOnce(json({}, 404)),
    );
    await expect(sessionAuthClient.redeemInvitation!('t')).rejects.toThrow(
      'invitation-address-mismatch',
    );
    await expect(sessionAuthClient.redeemInvitation!('t')).rejects.toThrow(
      'invitation-invalid',
    );
  });

  it('records a fresh sign-in once, after membership is known, and not during an invitation', async () => {
    window.sessionStorage.setItem('nennbox.signin.pending', '1');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ name: 'Neu' }))
      .mockResolvedValueOnce(json({ role: 'admin' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ name: 'Neu' }))
      .mockResolvedValueOnce(json({ role: 'admin' }));
    vi.stubGlobal('fetch', fetchMock);
    await sessionAuthClient.restoreInvitationSession!();
    expect(window.sessionStorage.getItem('nennbox.signin.pending')).toBe('1');
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(json({ name: 'Neu' }))
      .mockResolvedValueOnce(json({ role: 'admin' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ name: 'Neu' }))
      .mockResolvedValueOnce(json({ role: 'admin' }));
    await sessionAuthClient.restoreAdminSession();
    await sessionAuthClient.restoreAdminSession();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      '/auth/identity',
      '/admin/session',
      '/auth/session',
      '/auth/identity',
      '/admin/session',
    ]);
  });
});
