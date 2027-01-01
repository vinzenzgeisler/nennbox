import { rememberAdminReturnTo } from './adminReturnTo.js';
import type { AdminLocale } from '@nennbox/contracts';
import { oidcAuthClient } from './auth-oidc.js';

export type AuthIdentity = { name: string; role: string };
/** `no-access`: verified account without any organization membership. */
export type AdminSession = 'ready' | 'signed-out' | 'disabled' | 'no-access';
export type AuthLocale = AdminLocale;
export type EmailCodeResult = 'authenticated' | 'invalid';

/** Email-code proof offered by the built-in session client (ADR 0006). */
export interface EmailCodeAuth {
  requestEmailCode(email: string, locale: AuthLocale): Promise<string | void>;
  /** With `setupToken` the proof claims the first administrator instead of signing in. */
  verifyEmailCode(
    email: string,
    code: string,
    setupToken?: string,
    rememberMe?: boolean,
  ): Promise<EmailCodeResult>;
}

/** Browser auth transport supplied by the edition before the app is mounted. */
export interface AuthClient {
  restoreAdminSession(): Promise<AdminSession>;
  signIn(): Promise<void>;
  restoreInvitationSession?(): Promise<AdminSession>;
  redeemInvitation?(token: string): Promise<void>;
  signOut(): Promise<void>;
  getAdminIdentity(): AuthIdentity | null;
  /** Present only on clients that sign in with an email code. */
  emailCode?: EmailCodeAuth;
  /** The adapter must keep credentials on same-origin admin requests only. */
  adminFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

let activeClient: AuthClient = oidcAuthClient;

/** One client per browser app. `null` restores the Community default (also useful in tests). */
export function configureAuthClient(client: AuthClient | null): void {
  activeClient = client ?? oidcAuthClient;
}

/** The email-code capability of the active client, if any. */
export const getEmailCodeAuth = (): EmailCodeAuth | null =>
  activeClient.emailCode ?? null;

/**
 * Picks the browser auth transport from the server's own `/auth/config` before
 * the app mounts: built-in sessions when the deployment enables them, otherwise
 * the unchanged OIDC client. A failed lookup keeps the current client.
 */
export async function selectAuthClient(): Promise<void> {
  try {
    const response = await fetch('/auth/config', { cache: 'no-store' });
    if (!response.ok) return;
    const payload: unknown = await response.json();
    if ((payload as { session?: unknown } | null)?.session === true) {
      const { sessionAuthClient } = await import('./auth-session.js');
      configureAuthClient(sessionAuthClient);
    }
  } catch {
    /* keep the default client; the sign-in screen reports availability */
  }
}

export const restoreAdminSession = (): Promise<AdminSession> =>
  activeClient.restoreAdminSession();
export const signIn = (): Promise<void> => {
  rememberAdminReturnTo();
  return activeClient.signIn();
};
export const signOut = (): Promise<void> => activeClient.signOut();
export const getAdminIdentity = (): AuthIdentity | null =>
  activeClient.getAdminIdentity();
export const adminFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> => activeClient.adminFetch(input, init);

/** Invitation auth must not establish organization membership before explicit consent. */
export const restoreInvitationSession = (): Promise<AdminSession> => {
  if (!activeClient.restoreInvitationSession)
    return Promise.reject(new Error('Invitation authentication unavailable'));
  return activeClient.restoreInvitationSession();
};
export const redeemInvitation = (token: string): Promise<void> => {
  if (!activeClient.redeemInvitation)
    return Promise.reject(new Error('Invitation redemption unavailable'));
  return activeClient.redeemInvitation(token);
};
