// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureAuthClient, type AuthClient } from '../../auth.js';
import { SessionInvitation } from './SessionInvitation.js';

const token = 'b'.repeat(43);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const client = {
  restoreAdminSession: vi.fn(),
  restoreInvitationSession: vi.fn(),
  redeemInvitation: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  getAdminIdentity: () => ({ name: 'Anna Beispiel', role: 'Angemeldet' }),
  adminFetch: vi.fn(),
  emailCode: {
    requestEmailCode: vi.fn(),
    verifyEmailCode: vi.fn(),
  },
} satisfies AuthClient;
const button = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === text);
const mount = (value: string | null) =>
  act(async () => root.render(<SessionInvitation token={value} />));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  window.localStorage.setItem('nennbox.auth.locale', 'de');
  configureAuthClient(client);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  configureAuthClient(null);
  vi.unstubAllGlobals();
});

describe('invitation with built-in sign-in', () => {
  it('rejects a link without token', async () => {
    await mount(null);
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'unvollständig',
    );
    expect(client.restoreInvitationSession).not.toHaveBeenCalled();
  });

  it('shows the code form when signed out and never redeems before consent', async () => {
    client.restoreInvitationSession.mockResolvedValue('signed-out');
    await mount(token);
    expect(container.textContent).toContain('Du bist eingeladen');
    expect(container.querySelector('input[name=email]')).toBeTruthy();
    expect(client.redeemInvitation).not.toHaveBeenCalled();
  });

  it('redeems only after the explicit button and reports a different address', async () => {
    client.restoreInvitationSession.mockResolvedValue('ready');
    client.redeemInvitation.mockRejectedValueOnce(
      new Error('invitation-address-mismatch'),
    );
    await mount(token);
    expect(container.textContent).toContain('Anna Beispiel');
    expect(client.redeemInvitation).not.toHaveBeenCalled();
    await act(async () => button('Einladung annehmen')!.click());
    expect(client.redeemInvitation).toHaveBeenCalledWith(token);
    expect(container.querySelector('[role=alert]')?.textContent).toContain(
      'anderen E-Mail-Adresse',
    );
    client.redeemInvitation.mockResolvedValueOnce(undefined);
    await act(async () => button('Einladung annehmen')!.click());
    expect(container.textContent).toContain('Teil des Teams');
  });
});
