import { TeamRoleSchema, teamRoles } from '@nennbox/contracts';
import type {
  AdminSession,
  AuthClient,
  AuthIdentity,
  AuthLocale,
  EmailCodeResult,
} from './auth.js';

let identity: AuthIdentity | null = null;

function post(path: string, body?: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
}

/** `invitation`: only proves who the person is; joining needs explicit consent. */
async function restore(invitation: boolean): Promise<AdminSession> {
  const response = await fetch('/auth/identity', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (response.status === 401) {
    identity = null;
    return 'signed-out';
  }
  if (!response.ok) throw new Error('Authentication unavailable');
  const profile = (await response.json().catch(() => null)) as {
    name?: unknown;
  } | null;
  const name =
    typeof profile?.name === 'string' && profile.name ? profile.name : '';
  identity = { name: name || 'Angemeldet', role: 'Angemeldet' };
  if (invitation) return 'ready';
  const membership = await fetch('/admin/session', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  // A verified account without (or no longer with) a membership gets no administration.
  if (membership.status === 403) return 'no-access';
  if (!membership.ok) throw new Error('Organization sign-in failed');
  const session = (await membership.json().catch(() => null)) as {
    role?: unknown;
  } | null;
  const role = TeamRoleSchema.safeParse(session?.role);
  identity.role = role.success
    ? teamRoles[role.data].label
    : session?.role === 'member'
      ? 'Mitglied'
      : 'Angemeldet';
  await recordPendingSignIn();
  return 'ready';
}

// A fresh proof marks the sign-in as unrecorded; it is recorded once the person
// is known to be a member, never before an invitation has been accepted.
const pendingKey = 'nennbox.signin.pending';
const markSignIn = () => window.sessionStorage.setItem(pendingKey, '1');
const clearSignIn = () => window.sessionStorage.removeItem(pendingKey);
async function recordPendingSignIn(): Promise<void> {
  if (!window.sessionStorage.getItem(pendingKey)) return;
  clearSignIn();
  await post('/auth/session').catch(() => undefined);
}

export const sessionAuthClient: AuthClient = {
  restoreAdminSession: () => restore(false),
  restoreInvitationSession: () => restore(true),
  async redeemInvitation(token) {
    const response = await post('/auth/invitations/redeem', { token });
    if (response.status === 403) throw new Error('invitation-address-mismatch');
    if (!response.ok) throw new Error('invitation-invalid');
    clearSignIn();
    const recorded = await post('/auth/session');
    if (!recorded.ok) throw new Error('invitation-signin-incomplete');
  },
  /** Sign-in is the in-app code form; there is no redirect to leave for. */
  async signIn() {
    window.location.assign('/app');
  },
  async signOut() {
    identity = null;
    await post('/auth/logout').catch(() => undefined);
    window.location.assign('/app');
  },
  getAdminIdentity: () => identity,
  emailCode: {
    async requestEmailCode(email: string, locale: AuthLocale) {
      const response = await post('/auth/email-code/request', {
        email,
        locale,
      });
      // The server answers 202 for every address; anything else is a failure to deliver the request.
      if (response.status !== 202) throw new Error('code-request-failed');
      return response.headers.get('X-Nennbox-Preview-Request') ?? undefined;
    },
    async verifyEmailCode(
      email: string,
      code: string,
      setupToken?: string,
      rememberMe = true,
    ): Promise<EmailCodeResult> {
      const response = setupToken
        ? await post('/auth/setup', {
            token: setupToken,
            email,
            code,
            rememberMe,
          })
        : await post('/auth/email-code/redeem', { email, code, rememberMe });
      if (response.status === 204) {
        markSignIn();
        return 'authenticated';
      }
      if (response.status === 401) return 'invalid';
      throw new Error('code-verify-failed');
    },
  },
  adminFetch(input, init = {}) {
    // Cookies stay on same-origin requests; the browser adds the Origin header on writes.
    return fetch(input, { ...init, credentials: 'same-origin' });
  },
};
