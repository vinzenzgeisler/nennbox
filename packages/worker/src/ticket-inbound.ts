import { createHash } from 'node:crypto';
import {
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
  }): Promise<'published' | 'parked' | 'stale'>;
  cleanup(organizationId: string): Promise<void>;
}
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
      let mail: ParsedInboundMail | undefined;
      let reason: string | undefined;
      try {
        if (item.oversized) throw new Error('raw-too-large');
        mail = await parseTicketMail(item.source, input.authservId);
        if (mail.text.length > 20000) throw new Error('text-too-large');
      } catch (error) {
        reason =
          error instanceof Error && /^[a-z-]+$/.test(error.message)
            ? error.message
            : 'invalid-mail';
      }
      // Invalid MIME gets a content receipt; oversized items cannot expose bytes.
      const messageId =
        mail?.messageId ??
        '<invalid-' +
          createHash('sha256')
            .update(item.source)
            .update(item.oversized ? item.transportId : '')
            .digest('hex') +
          '>';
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
      const ticketId = !ambiguous && routes.size === 1 ? [...routes][0]! : null;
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
        ...(reason
          ? { reason }
          : ambiguous
            ? { reason: 'ambiguous-route' }
            : {}),
      });
      if (outcome !== 'stale') await port.acknowledge(item.transportId);
    }
  } finally {
    await port.close();
  }
}
