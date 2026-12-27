import { z } from 'zod';
import { adminFetch } from '../../auth.js';

export const TicketStatus = z.enum(['open', 'waiting_participant', 'resolved']);
const Message = z.object({
  id: z.string(),
  body: z.string(),
  author: z.enum(['participant', 'office', 'system']),
  internal: z.boolean(),
  createdAt: z.string(),
});
export const TicketSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  registrationGroupId: z.string().nullable(),
  entryId: z.string().nullable(),
  subject: z.string(),
  status: TicketStatus,
  assigneeId: z.string().nullable(),
  participantEmail: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  unreadCount: z.number().optional(),
  messages: z.array(Message).optional(),
  audit: z
    .array(
      z.object({
        id: z.string(),
        action: z.enum(['created', 'replied', 'updated']),
        actor: z.string(),
        changes: z.record(z.string(), z.unknown()),
        occurredAt: z.string(),
      }),
    )
    .optional(),
});
export type Ticket = z.infer<typeof TicketSchema>;
export type TicketFilters = {
  search?: string;
  assignee?: string;
  olderThanDays?: string;
  sort?: string;
  eventId?: string;
  group?: string;
  entry?: string;
  status?: string;
};
export function ticketEndpoint(portal: boolean) {
  return portal ? '/public/driver-portal/tickets' : '/admin/tickets';
}
export async function ticketRequest(
  portal: boolean,
  path = '',
  init: RequestInit = {},
) {
  const request = portal ? fetch : adminFetch;
  const response = await request(ticketEndpoint(portal) + path, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.status === 204 ? null : (response.json() as Promise<unknown>);
}
export const ticketMutation = (
  body: unknown,
  method = 'POST',
): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
export async function loadTickets(
  portal: boolean,
  filters: TicketFilters,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams(
    Object.entries({
      search: filters.search,
      assignee: filters.assignee,
      olderThanDays: filters.olderThanDays,
      sort: filters.sort,
      eventId: filters.eventId,
      registrationGroupId: filters.group,
      entryId: filters.entry,
      status: filters.status,
    }).filter((pair): pair is [string, string] => !!pair[1]),
  );
  return z
    .object({ tickets: z.array(TicketSchema) })
    .parse(
      await ticketRequest(
        portal,
        '?' + query.toString(),
        signal ? { signal } : {},
      ),
    ).tickets;
}
export async function loadTicket(
  portal: boolean,
  id: string,
  signal?: AbortSignal,
) {
  return TicketSchema.parse(
    await ticketRequest(
      portal,
      '/' + encodeURIComponent(id),
      signal ? { signal } : {},
    ),
  );
}
export function ticketChanged() {
  window.dispatchEvent(new Event('tickets-changed'));
}
