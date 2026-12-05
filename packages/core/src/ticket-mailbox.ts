import type { RequestContext } from './context.js';
export interface ParkedTicketMail {
  messageId: string;
  /** 'parked': readable mail that could not be attributed; 'failed': refused or errored. */
  status: 'parked' | 'failed';
  reason: string | null;
  sender: string | null;
  subject: string | null;
  body: string | null;
  createdAt: string;
}
export interface TicketMailboxRepository {
  /** Sanitized, bounded content of unattributed and failed mail (30 days). */
  parked(context: RequestContext): Promise<ParkedTicketMail[]>;
  assignees(context: RequestContext): Promise<{ id: string; name: string }[]>;
  /** Clears the content; the receipt stays so a retry cannot re-park it. */
  discard(context: RequestContext, messageId: string): Promise<boolean>;
  /** Adds the mail to a ticket as an internal note (never visible to the participant). */
  assign(
    context: RequestContext,
    messageId: string,
    ticketId: string,
  ): Promise<boolean>;
}
