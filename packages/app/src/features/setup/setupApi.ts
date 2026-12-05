import { adminFetch } from '../../auth.js';
import type { AuthLocale } from '../../auth.js';
import type { MailFailure } from './setup-copy.js';

export type ClubDetails = {
  name: string;
  address: string;
  imprintUrl: string;
  privacyUrl: string;
};

/** The server's default name before the club has chosen one. */
const defaultName = 'NENNBOX';

/** `keepDefaultName` shows the stored name as is (settings) instead of an empty field (assistant). */
export async function loadClub(
  keepDefaultName = false,
): Promise<ClubDetails | null> {
  try {
    const response = await adminFetch('/admin/organization');
    if (!response.ok) return null;
    const org = (await response.json()) as Record<string, string | null>;
    return {
      name:
        org.name === defaultName && !keepDefaultName ? '' : (org.name ?? ''),
      address: org.address ?? '',
      imprintUrl: org.imprintUrl ?? '',
      privacyUrl: org.privacyUrl ?? '',
    };
  } catch {
    return null;
  }
}

export async function saveClub(details: ClubDetails): Promise<boolean> {
  const empty = (value: string) => value.trim() || null;
  try {
    const response = await adminFetch('/admin/organization', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: details.name.trim(),
        address: empty(details.address),
        imprintUrl: empty(details.imprintUrl),
        privacyUrl: empty(details.privacyUrl),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export type MailTestOutcome =
  | { ok: true }
  | { ok: false; code: MailFailure; detail?: string }
  | { ok: false; code: 'too_many' | 'server_down' };

/**
 * One real test mail. Signed in, the administrator's session authorizes it; before
 * the first administrator exists the operator's setup code does.
 */
export async function sendTestMail(
  to: string,
  locale: AuthLocale,
  setupToken?: string,
): Promise<MailTestOutcome> {
  try {
    const body = JSON.stringify({ to, locale, token: setupToken });
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    };
    const response = setupToken
      ? await fetch('/auth/setup/mail-test', init)
      : await adminFetch('/admin/setup/mail-test', init);
    if (response.status === 429) return { ok: false, code: 'too_many' };
    if (!response.ok) return { ok: false, code: 'server_down' };
    return (await response.json()) as MailTestOutcome;
  } catch {
    return { ok: false, code: 'server_down' };
  }
}
