import { createHmac } from 'node:crypto';
import {
  ticketReplyAddress,
  resolveTicketReplyAddress,
} from './inbound-mail-routing.js';
const sourceKey = (key: string) => {
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error('Invalid ticket reply key');
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update('nennbox-mail-source:v1')
    .digest('hex');
};
/** Domain separation prevents converting a ticket reply address into a source-mail route. */
export function sourceMailReplyAddress(input: {
  key: string;
  organizationId: string;
  outboxId: string;
  domain: string;
}): string {
  return ticketReplyAddress({
    ...input,
    key: sourceKey(input.key),
    ticketId: input.outboxId,
  }).replace(/^t\+/, 'm+');
}
export function resolveSourceMailReplyAddress(
  address: string,
  input: { key: string; organizationId: string; domain: string },
): string | null {
  if (!/^m\+/i.test(address)) return null;
  return resolveTicketReplyAddress(address.replace(/^m\+/i, 't+'), {
    ...input,
    key: sourceKey(input.key),
  });
}
