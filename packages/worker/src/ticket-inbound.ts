import { createHash } from 'node:crypto';
import {
  InboundMailRejection,
  resolveTicketReplyAddress,
  resolveSourceMailReplyAddress,
  type InboundMailPort,
  type ParsedInboundMail,
} from '@nennbox/core';
import { parseTicketMail } from './ticket-mail-parser.js';
export interface TicketInboundStore {
  claim(organizationId: string, messageId: string): Promise<string | null>;
  settled(organizationId: string, messageId: string): Promise<boolean>;
  finish(input: {
    organizationId: string;
    messageId: string;
    token: string;
    ticketId: string | null;
    sourceMailId?: string;
    mail?: ParsedInboundMail;
    reason?: string;
    info?: { sender?: string; subject?: string };
  }): Promise<'published' | 'parked' | 'stale'>;
  /** Marks the receipt failed (tenant-scoped, short code, bounded sanitized info). */
  fail(input: {
    organizationId: string;
    messageId: string;
    reason: string;
    info?: { sender?: string; subject?: string };
  }): Promise<void>;
  cleanup(organizationId: string): Promise<void>;
}
const invalidMessageId = (item: { source: Uint8Array; transportId: string }) =>
  '<invalid-' +
  createHash('sha256')
    .update(item.source)
    .update(item.transportId)
    .digest('hex') +
  '>';
const reasonCode = (error: unknown) =>
  error instanceof Error && /^[a-z-]{1,40}$/.test(error.message)
    ? error.message
    : 'invalid-mail';
/**
 * One failing mail never blocks the mailbox: every item is isolated, recorded as a failed
 * receipt when processing throws, acknowledged once durable, and the poll continues.
 */
export async function ingestTicketMailbox(input: {
  port: InboundMailPort;
  repository: TicketInboundStore;
  organizationId: string;
  key: string;
  domain: string;
  authservId?: string;
}): Promise<void> {
  const { port, repository, organizationId } = input;
  try {
    await repository.cleanup(organizationId);
    for await (const item of port.poll()) {
      let messageId = invalidMessageId(item);
      let info: { sender?: string; subject?: string } | undefined;
      try {
        let mail: ParsedInboundMail | undefined;
        let reason: string | undefined;
        try {
          if (item.oversized) throw new Error('raw-too-large');
          mail = await parseTicketMail(item.source, input.authservId);
          if (mail.text.length > 20000) throw new Error('text-too-large');
        } catch (error) {
          reason = reasonCode(error);
          if (error instanceof InboundMailRejection) info = error.info;
        }
        // Invalid MIME gets a content receipt; oversized items cannot expose bytes.
        if (mail) messageId = mail.messageId;
        const token = await repository.claim(organizationId, messageId);
        if (!token) {
          if (await repository.settled(organizationId, messageId))
            await port.acknowledge(item.transportId);
          continue;
        }
        const routes = new Set(
          (mail?.recipients ?? []).flatMap((address) => {
            const id = resolveTicketReplyAddress(address, input);
            return id ? [id] : [];
          }),
        );
        const sourceRoutes = new Set(
          (mail?.recipients ?? []).flatMap((address) => {
            const id = resolveSourceMailReplyAddress(address, input);
            return id ? [id] : [];
          }),
        );
        const ambiguous = routes.size + sourceRoutes.size > 1;
        const ticketId =
          !ambiguous && routes.size === 1 ? [...routes][0]! : null;
        const sourceMailId =
          !ambiguous && sourceRoutes.size === 1
            ? [...sourceRoutes][0]
            : undefined;
        const outcome = await repository.finish({
          organizationId,
          messageId,
          token,
          ticketId,
          ...(sourceMailId ? { sourceMailId } : {}),
          ...(mail ? { mail } : {}),
          ...(info ? { info } : {}),
          ...(reason
            ? { reason }
            : ambiguous
              ? { reason: 'ambiguous-route' }
              : {}),
        });
        if (outcome !== 'stale') await port.acknowledge(item.transportId);
      } catch {
        // Record and acknowledge so this mail cannot be retried forever; if even the
        // receipt cannot be written (e.g. database outage) leave it unseen and move on.
        try {
          await repository.fail({
            organizationId,
            messageId,
            reason: 'processing-error',
            ...(info ? { info } : {}),
          });
          await port.acknowledge(item.transportId);
        } catch {
          console.warn('Ticket mail could not be recorded; will retry');
        }
      }
    }
  } finally {
    await port.close();
  }
}
