import { isIP } from 'node:net';

export interface PreviewMailboxConfig {
  NENNBOX_PREVIEW_MAILBOX_URL?: string | undefined;
  NENNBOX_STAGE?: string | undefined;
}

/** Literal private addresses only: no DNS rebinding, redirects or URL credentials. */
export function previewMailboxUrl(config: PreviewMailboxConfig, mode: string) {
  const value = config.NENNBOX_PREVIEW_MAILBOX_URL;
  if (!value) return undefined;
  const fail = () => {
    throw new Error(
      'Preview mailbox requires preview stage, Community and a private HTTP(S) origin',
    );
  };
  if (mode === 'cloud' || config.NENNBOX_STAGE !== 'preview') return fail();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail();
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const parts = host.split('.').map(Number);
  const privateHost =
    host === 'localhost' ||
    (isIP(host) === 4 &&
      (parts[0] === 127 ||
        parts[0] === 10 ||
        (parts[0] === 172 && parts[1]! >= 16 && parts[1]! <= 31) ||
        (parts[0] === 192 && parts[1] === 168))) ||
    (isIP(host) === 6 && (host === '::1' || /^(fc|fd)/.test(host)));
  if (
    !privateHost ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    return fail();
  return url.origin;
}

type Mail = { ID: string; To: { Address: string }[]; Created: string };
export async function readPreviewMail(
  origin: string,
  request: {
    email: string;
    since: number;
    kind: 'code' | 'link';
    eventSlug?: string;
  },
) {
  const get = async (path: string) => {
    const response = await fetch(origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Mailbox unavailable');
    return response.json();
  };
  const query = encodeURIComponent(
    'to:"' + request.email.replace(/["\\]/g, '') + '"',
  );
  const result = await get('/api/v1/search?query=' + query + '&limit=100');
  const newest = (result.messages as Mail[])
    .filter(
      (mail) =>
        mail.To.some((to) => to.Address.toLowerCase() === request.email) &&
        Date.parse(mail.Created) > request.since,
    )
    .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
  if (!newest) return null;
  const mail = await get('/api/v1/message/' + encodeURIComponent(newest.ID));
  // Recheck the full message too; never expose HTML or the entire mailbox.
  if (
    !mail.To?.some(
      (to: { Address: string }) => to.Address.toLowerCase() === request.email,
    )
  )
    return null;
  const text = String(mail.Text ?? '');
  if (request.kind === 'code') {
    if (!['Dein Anmeldecode', 'Your sign-in code'].includes(mail.Subject))
      return null;
    const code = text.match(/\b\d{6}\b/)?.[0];
    return code ? { code } : null;
  }
  for (const candidate of text.match(/https?:\/\/[^\s<>"']+/g) ?? []) {
    try {
      const link = new URL(candidate);
      if (
        link.pathname ===
          '/events/' +
            encodeURIComponent(request.eventSlug ?? '') +
            '/my-entry' &&
        new URLSearchParams(link.hash.slice(1)).has('token')
      )
        return { link: link.pathname + link.search + link.hash };
    } catch {
      /* Not a URL. */
    }
  }
  return null;
}
