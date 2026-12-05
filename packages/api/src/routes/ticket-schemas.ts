import { z } from 'zod';
import { ticketStatuses } from '@nennbox/core';

export const ticketId = z.string().uuid();
export const ticketBody = z.string().trim().min(1).max(20_000);
export const ticketSubject = z.string().trim().min(1).max(200);
export const ticketStatus = z.enum(ticketStatuses);

/** JSON omits absent optional fields; keep domain inputs equally precise. */
export function definedTicketFields<T extends object>(
  input: T,
): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]: Exclude<T[K], undefined> };
}
