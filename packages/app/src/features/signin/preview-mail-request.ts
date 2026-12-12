/** Preserve the preview capability header without exposing mailbox configuration. */
export async function requestPreviewLink(body: {
  eventSlug: string;
  email: string;
  locale: 'de' | 'en';
}) {
  const response = await fetch('/public/driver-portal/request', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Request failed');
  return response.headers.get('X-Nennbox-Preview-Request') ?? undefined;
}
