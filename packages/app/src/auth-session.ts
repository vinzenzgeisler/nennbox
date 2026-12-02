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

async function roleLabel(): Promise<string> {
  const response = await fetch('/admin/session', {
    credentials: 'same-origin',
    cache: 'no-store',
  }).catch(() => null);
  if (!response?.ok) return 'Angemeldet';
  const session = (await response.json().catch(() => null)) as {
    role?: unknown;
  } | null;
  const role = TeamRoleSchema.safeParse(session?.role);
  if (role.success) return teamRoles[role.data].label;
  return session?.role === 'member' ? 'Mitglied' : 'Angemeldet';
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
  if (invitation) {
    identity = { name: name || 'Angemeldet', role: 'Angemeldet' };
    return 'ready';
  }
  const recorded = await post('/auth/session');
  if (recorded.status === 403) {
    identity = { name: name || 'Angemeldet', role: 'Angemeldet' };
    return 'no-access';
  }
  if (!recorded.ok) throw new Error('Organization sign-in failed');
  identity = { name: name || 'Angemeldet', role: await roleLabel() };
  return 'ready';
}

export const sessionAuthClient: AuthClient = {
  restoreAdminSession: () => restore(false),
  restoreInvitationSession: () => restore(true),
  async redeemInvitation(token) {
    const response = await post('/auth/invitations/redeem', { token });
    if (response.status === 403) throw new Error('invitation-address-mismatch');
    if (!response.ok) throw new Error('invitation-invalid');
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
    },
    async verifyEmailCode(
      email: string,
      code: string,
      setupToken?: string,
    ): Promise<EmailCodeResult> {
      const response = setupToken
        ? await post('/auth/setup', { token: setupToken, email, code })
        : await post('/auth/email-code/redeem', { email, code });
      if (response.status === 204) return 'authenticated';
      if (response.status === 401) return 'invalid';
      throw new Error('code-verify-failed');
    },
  },
  adminFetch(input, init = {}) {
    // Cookies stay on same-origin requests; the browser adds the Origin header on writes.
    return fetch(input, { ...init, credentials: 'same-origin' });
  },
};
