// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient } from '../../auth.js';
import { App } from '../../App.js';
import { markInvitationLogin } from './invitation-session.js';

const token = 'a'.repeat(43);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const client = {
  restoreAdminSession: vi.fn().mockResolvedValue('ready'),
  restoreInvitationSession: vi.fn().mockResolvedValue('ready'),
  redeemInvitation: vi.fn().mockResolvedValue(undefined),
  signIn: vi.fn().mockResolvedValue(undefined),
  signOut: vi.fn().mockResolvedValue(undefined),
  getAdminIdentity: () => ({ name: 'Eva Beispiel', role: 'Angemeldet' }),
  adminFetch: vi.fn(),
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  window.sessionStorage.clear();
  configureAuthClient(client);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  window.localStorage.setItem('nennbox.auth.locale', 'de');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            organizationName: 'MSC Beispiel',
            role: 'office',
            invitedBy: 'Eva Einladend',
            logoUrl: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  configureAuthClient(null);
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
const mount = () =>
  act(async () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
const button = (name: string) =>
  [...container.querySelectorAll('button')].find(
    (item) => item.textContent === name,
  )!;

describe('invitation information and explicit consent', () => {
  it('rechecks the same link reopened in this tab after revocation', async () => {
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    await mount();
    expect(container.textContent).toContain('MSC Beispiel');
    vi.mocked(fetch).mockImplementation(
      async () => new Response('{}', { status: 404 }),
    );
    await act(async () => {
      window.history.replaceState(null, '', `/invitation#token=${token}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(container.textContent).toContain('Einladung nicht verfügbar');
    expect(button('Einladung annehmen')).toBeUndefined();
    expect(client.redeemInvitation).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });
  it('does not authenticate or show acceptance controls for unavailable invitations', async () => {
    vi.mocked(fetch).mockImplementation(
      async () => new Response('{}', { status: 404 }),
    );
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    await mount();
    expect(container.textContent).toContain('Einladung nicht verfügbar');
    expect(container.textContent).toContain(
      'abgelaufen, widerrufen oder bereits angenommen',
    );
    expect(client.restoreInvitationSession).not.toHaveBeenCalled();
    expect(client.redeemInvitation).not.toHaveBeenCalled();
    expect(button('Einladung annehmen')).toBeUndefined();
  });
  it('translates club role and the legacy team fallback without refetching or redeeming', async () => {
    vi.mocked(fetch).mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            organizationName: 'MSC Beispiel',
            role: 'office',
            invitedBy: null,
            logoUrl: null,
          }),
          { status: 200 },
        ),
    );
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    await mount();
    expect(container.textContent).toContain('Das Team von MSC Beispiel');
    const before = vi.mocked(fetch).mock.calls.length;
    await act(async () => button('English').click());
    expect(container.textContent).toContain(
      'The team at MSC Beispiel invited you to MSC Beispiel as Entry office.',
    );
    expect(button('Accept invitation')).toBeDefined();
    expect(vi.mocked(fetch).mock.calls.length).toBe(before);
    expect(client.redeemInvitation).not.toHaveBeenCalled();
  });
  it('names only the assigned events of a restricted invitation in both languages', async () => {
    vi.mocked(fetch).mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            organizationName: 'MSC Beispiel',
            role: 'admin',
            invitedBy: 'Eva Einladend',
            logoUrl: null,
            eventNames: ['Frühjahrslauf', 'Herbstlauf'],
          }),
          { status: 200 },
        ),
    );
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    await mount();
    expect(container.textContent).toContain(
      'Zugang nur zu: Frühjahrslauf, Herbstlauf.',
    );
    expect(container.textContent).toContain('ohne Verein, Team');
    await act(async () => button('English').click());
    expect(container.textContent).toContain(
      'Access limited to: Frühjahrslauf, Herbstlauf.',
    );
  });
  it('removes the fragment, does not bootstrap the app or redeem on opening, and requires consent', async () => {
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    await mount();
    expect(window.location.hash).toBe('');
    expect(container.textContent).toContain('MSC Beispiel');
    expect(container.textContent).toContain(
      'Eva Einladend hat dich zu MSC Beispiel als Nennbüro eingeladen.',
    );
    expect(container.textContent).toContain('Eva Beispiel');
    expect(client.restoreAdminSession).not.toHaveBeenCalled();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.every(([url]) => url === '/public/team-invitations/info'),
    ).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/public/team-invitations/info',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    );
    expect(client.redeemInvitation).not.toHaveBeenCalled();
    await act(async () => button('Einladung annehmen').click());
    expect(client.redeemInvitation).toHaveBeenCalledExactlyOnceWith(token);
    expect(container.textContent).toContain('Die Einladung wurde angenommen.');
    expect(window.sessionStorage.length).toBe(0);
  });
  it('preserves the token through login and routes the callback outside the admin shell', async () => {
    client.restoreInvitationSession.mockResolvedValueOnce('signed-out');
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    // Avoid StrictMode remount in this signed-out case to keep the mocked state stable.
    await act(async () => root.render(<App />));
    await act(async () => button('Anmelden').click());
    expect(client.signIn).toHaveBeenCalledOnce();
    expect(client.redeemInvitation).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    root = createRoot(container);
    window.history.replaceState(
      null,
      '',
      '/auth/callback?code=opaque&state=opaque',
    );
    await mount();
    expect(button('Einladung annehmen')).toBeDefined();
    expect(client.restoreAdminSession).not.toHaveBeenCalled();
    expect(client.redeemInvitation).not.toHaveBeenCalled();
  });
  it('reports invalid links without attempting authentication', async () => {
    window.history.replaceState(null, '', '/invitation#token=short');
    await mount();
    expect(container.textContent).toContain('ungültig');
    expect(fetch).not.toHaveBeenCalled();
    expect(client.restoreInvitationSession).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });
  it('keeps the invitation available after a rejected explicit acceptance', async () => {
    window.history.replaceState(null, '', `/invitation#token=${token}`);
    markInvitationLogin();
    client.redeemInvitation.mockRejectedValueOnce(
      new Error('Einladung abgelaufen'),
    );
    await mount();
    await act(async () => button('Einladung annehmen').click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Einladung abgelaufen',
    );
    expect(button('Einladung annehmen').disabled).toBe(false);
  });
});
