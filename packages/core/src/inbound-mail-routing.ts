import { createHmac, timingSafeEqual } from 'node:crypto';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function signature(
  key: string,
  organizationId: string,
  ticketId: string,
): string {
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error('Invalid ticket reply key');
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update('ticket-reply:v1:' + organizationId + ':' + ticketId)
    .digest('hex')
    .slice(0, 24);
}
export function ticketReplyAddress(input: {
  key: string;
  organizationId: string;
  ticketId: string;
  domain: string;
}): string {
  if (
    !uuid.test(input.ticketId) ||
    !uuid.test(input.organizationId) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.domain)
  )
    throw new Error('Invalid ticket reply route');
  const id = input.ticketId.toLowerCase();
  return (
    't+' +
    id.replace(/-/g, '') +
    '.' +
    signature(input.key, input.organizationId, id) +
    '@' +
    input.domain.toLowerCase()
  );
}
export function resolveTicketReplyAddress(
  address: string,
  input: { key: string; organizationId: string; domain: string },
): string | null {
  const match = /^t\+([a-f0-9]{32})\.([a-f0-9]{24})@(.+)$/i.exec(address);
  if (!match || match[3]?.toLowerCase() !== input.domain.toLowerCase())
    return null;
  const raw = match[1]!.toLowerCase();
  const id =
    raw.slice(0, 8) +
    '-' +
    raw.slice(8, 12) +
    '-' +
    raw.slice(12, 16) +
    '-' +
    raw.slice(16, 20) +
    '-' +
    raw.slice(20);
  const expected = signature(input.key, input.organizationId, id);
  return timingSafeEqual(
    Buffer.from(match[2]!.toLowerCase()),
    Buffer.from(expected),
  )
    ? id
    : null;
}
