import type { RequestContext } from './context.js';
export interface ParkedTicketMail {
  messageId: string;
  reason: string | null;
  sender: string | null;
  subject: string | null;
  body: string | null;
  createdAt: string;
}
export interface TicketMailboxRepository {
  parked(context: RequestContext): Promise<ParkedTicketMail[]>;
  assignees(context: RequestContext): Promise<{ id: string; name: string }[]>;
}
