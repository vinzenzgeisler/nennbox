import { ImapFlow } from 'imapflow';
import { INBOUND_MAIL_LIMITS, type InboundMailPort } from '@nennbox/core';
import type { TicketMailConfig } from './ticket-mail-config.js';
/** TLS=false means mandatory STARTTLS, never plaintext credentials. No protocol logging. */
export function createTicketImapPort(
  config: TicketMailConfig,
): InboundMailPort {
  let client: ImapFlow | undefined;
  return {
    async *poll() {
      client = new ImapFlow({
        host: config.host,
        port: config.port,
        secure: config.secure,
        doSTARTTLS: !config.secure,
        auth: { user: config.user, pass: config.password },
        logger: false,
        tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
        connectionTimeout: 15000,
        socketTimeout: 30000,
      });
      await client.connect();
      const mailbox = await client.mailboxOpen(config.mailbox);
      const uids = await client.search({ seen: false }, { uid: true });
      // Bound each pass; acknowledge only after durable processing.
      for (const uid of (uids || []).slice(0, 50)) {
        const metadata = await client.fetchOne(
          uid,
          { size: true },
          { uid: true },
        );
        if (!metadata) continue;
        const transportId = String(mailbox.uidValidity) + ':' + uid;
        if ((metadata.size ?? Infinity) > INBOUND_MAIL_LIMITS.rawBytes) {
          yield { transportId, source: new Uint8Array(), oversized: true };
          continue;
        }
        const message = await client.fetchOne(
          uid,
          { source: { start: 0, maxLength: INBOUND_MAIL_LIMITS.rawBytes + 1 } },
          { uid: true },
        );
        if (message && message.source)
          yield { transportId, source: message.source };
      }
    },
    async acknowledge(id) {
      if (!client || !/^\d+:\d+$/.test(id))
        throw new Error('IMAP acknowledgement unavailable');
      await client.messageFlagsAdd(id.split(':')[1]!, ['\\Seen'], {
        uid: true,
      });
    },
    async close() {
      if (client) {
        try {
          await client.logout();
        } finally {
          client = undefined;
        }
      }
    },
  };
}
