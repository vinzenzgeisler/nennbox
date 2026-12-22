import type { RequestContext } from './context.js';
import {
  sanitizeInboundHeader,
  sanitizeInboundText,
} from './inbound-mail-text.js';

export const ticketStatuses = [
  'open',
  'waiting_participant',
  'resolved',
] as const;
export type TicketStatus = (typeof ticketStatuses)[number];
export type TicketAuthor = 'participant' | 'office' | 'system';
export interface Ticket {
  id: string;
  eventId: string;
  registrationGroupId: string | null;
  entryId: string | null;
  subject: string;
  participantEmail: string;
  status: TicketStatus;
  assigneeId: string | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface TicketMessage {
  id: string;
  ticketId: string;
  body: string;
  author: TicketAuthor;
  internal: boolean;
  createdAt: string;
}
export interface TicketAudit {
  id: string;
  action: 'created' | 'replied' | 'updated';
  actor: string;
  changes: Record<string, unknown>;
  occurredAt: string;
}
export interface TicketDetail extends Ticket {
  messages: TicketMessage[];
  /** Never included in the participant projection. */
  audit: TicketAudit[];
}
export interface TicketFilter {
  search?: string;
  assignee?: string;
  olderThanDays?: number;
  sort?: 'updated' | 'oldest' | 'created';
  eventId?: string;
  registrationGroupId?: string;
  entryId?: string;
  status?: TicketStatus;
}
export interface TicketCreate {
  eventId: string;
  registrationGroupId?: string;
  entryId?: string;
  subject: string;
  body: string;
  participantEmail: string;
  author: 'participant' | 'office';
}
export interface TicketReply {
  body: string;
  author: TicketAuthor;
  internal?: boolean;
  registrationGroupId?: string;
}
export interface TicketUpdate {
  status?: TicketStatus;
  assigneeId?: string | null;
}
/**
 * registrationGroupId is an authorization scope, not an untrusted request filter:
 * portal callers MUST resolve it from a live ordinary driver-portal session (never
 * a health-erasure-only session). Office operations require ticket:read/write.
 * get marks the returned public/office messages read for that audience.
 */
export interface TicketRepository {
  list(context: RequestContext, filter: TicketFilter): Promise<Ticket[]>;
  get(
    context: RequestContext,
    id: string,
    options?: {
      registrationGroupId?: string;
      publicOnly?: boolean;
    },
  ): Promise<TicketDetail | null>;
  create(context: RequestContext, input: TicketCreate): Promise<TicketDetail>;
  reply(
    context: RequestContext,
    id: string,
    input: TicketReply,
  ): Promise<TicketDetail | null>;
  update(
    context: RequestContext,
    id: string,
    input: TicketUpdate,
  ): Promise<TicketDetail | null>;
  unreadCount(context: RequestContext): Promise<number>;
}
export function validateTicketText(
  value: string,
  field: 'subject' | 'body',
): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > (field === 'subject' ? 200 : 20_000)
  )
    throw new Error(`Invalid ticket ${field}`);
  // Subjects become mail headers and list titles: one line, no control characters.
  const text =
    field === 'subject'
      ? sanitizeInboundHeader(value, 200)
      : sanitizeInboundText(value).trim();
  if (!text) throw new Error(`Invalid ticket ${field}`);
  return text;
}
export function assertTicketStatus(
  value: string,
): asserts value is TicketStatus {
  if (!ticketStatuses.includes(value as TicketStatus))
    throw new Error('Invalid ticket status');
}
