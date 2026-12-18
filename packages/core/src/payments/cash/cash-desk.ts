import type { RequestContext } from '../../context.js';
import type { CashSession } from './cash-session.js';

export interface CashDeskRepository {
  reports(
    ctx: RequestContext,
    eventId: string,
  ): Promise<{ sessions: CashSession[] } | null>;
  list(
    ctx: RequestContext,
    eventId: string,
    actor: string,
  ): Promise<{ sessions: CashSession[] } | null>;
  open(
    ctx: RequestContext,
    eventId: string,
    actor: string,
    label: string,
    openingCashCents?: number,
  ): Promise<CashSession>;
  book(
    ctx: RequestContext,
    eventId: string,
    sessionId: string,
    actor: string,
    input: {
      invoiceId: string;
      method: 'cash' | 'card';
      expectedOpenCents: number;
    },
  ): Promise<{ paymentId: string }>;
  close(
    ctx: RequestContext,
    eventId: string,
    sessionId: string,
    actor: string,
    countedCashCents: number,
  ): Promise<CashSession>;
}
