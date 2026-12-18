import type {
  ActiveMethods,
  JournalPage,
  PaymentOverview,
  PaymentTimingSettings,
  ReceivableDetail,
  ReceivableList,
  RefundQueue,
} from '@nennbox/contracts';
import type { RequestContext } from './context.js';
import type { BankStatementRepository } from './payments/bank/bank-statements.js';

export interface ReceivablesQuery {
  scope: 'open' | 'paid' | 'all';
  filter?: 'overdue' | 'partial' | undefined;
  classId?: string | undefined;
  method?: 'transfer' | 'online' | 'onsite' | 'none' | undefined;
  entryStatus?: string | undefined;
  search?: string | undefined;
  sort: 'due' | 'open' | 'payer' | 'reference';
  limit: number;
  offset: number;
}

export interface JournalFilter {
  from?: string | undefined;
  to?: string | undefined;
  method?: 'transfer' | 'online' | 'cash' | 'card' | undefined;
  kind?: 'payment' | 'refund' | 'correction' | undefined;
  limit: number;
  offset: number;
}

export type ReminderResult =
  | { status: 'queued'; reminderId: string; level: number }
  | { status: 'skipped'; reason: string };

export type AreaActionResult = { ok: true } | { ok: false; reason: string };

/** What a receipt (Beleg) shows for one ledger row. */
export interface PaymentReceiptData {
  kind: 'payment' | 'refund';
  receiptNumber: string;
  receivedAt: Date;
  amountCents: number;
  currency: string;
  method: string;
  payerName: string;
  eventName: string;
  paymentReference: string;
  organizationName: string;
  organizationAddress: string | null;
  primaryColor: string;
}

export interface MethodChangePreviewResult {
  removed: string[];
  accountChanged: boolean;
  impact: {
    openInvoices: number;
    participants: number;
    pendingCheckouts: number;
  };
  eventIds: string[];
  needsConfirmation: boolean;
}

export interface CashSession {
  payments: Array<{
    id: string;
    invoiceId: string;
    reference: string;
    method: string;
    amountCents: number;
    reversedCents?: number;
    occurredAt: string;
  }>;
  id: string;
  label: string;
  actor: string;
  openedAt: string;
  closedAt: string | null;
  openingCashCents: number;
  cashCents: number;
  cardCents: number;
  countedCashCents: number | null;
  differenceCents: number | null;
}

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

/**
 * Read models and actions of the payment area (#285). Every method is tenant-scoped through
 * the request context; permissions are checked by the caller and again where money moves.
 */
export interface PaymentsAreaRepository {
  cash?: CashDeskRepository;
  /** Bank statement reconciliation (#287). */
  bank?: BankStatementRepository;
  activeMethods(
    ctx: RequestContext,
    eventId: string,
  ): Promise<ActiveMethods | null>;
  overview(
    ctx: RequestContext,
    eventId: string,
  ): Promise<PaymentOverview | null>;
  receivables(
    ctx: RequestContext,
    eventId: string,
    query: ReceivablesQuery,
  ): Promise<ReceivableList | null>;
  detail(
    ctx: RequestContext,
    invoiceId: string,
  ): Promise<ReceivableDetail | null>;
  journal(
    ctx: RequestContext,
    eventId: string,
    query: JournalFilter,
  ): Promise<JournalPage | null>;
  refundQueue(
    ctx: RequestContext,
    eventId: string,
  ): Promise<RefundQueue | null>;
  timing(
    ctx: RequestContext,
    eventId: string,
  ): Promise<PaymentTimingSettings | null>;
  saveTiming(
    ctx: RequestContext,
    eventId: string,
    settings: PaymentTimingSettings,
    actor: string,
  ): Promise<{
    settings: PaymentTimingSettings;
    updatedInvoices: number;
  } | null>;
  remind(
    ctx: RequestContext,
    invoiceId: string,
    actor: string,
    origin: string | null,
  ): Promise<ReminderResult>;
  cancelInvoice(
    ctx: RequestContext,
    invoiceId: string,
    reason: string,
    actor: string,
  ): Promise<AreaActionResult>;
  reopenRefund(
    ctx: RequestContext,
    intentId: string,
  ): Promise<AreaActionResult>;
  adjustRefund(
    ctx: RequestContext,
    input: { intentId: string; percent: number; reason: string; actor: string },
  ): Promise<AreaActionResult>;
  markRefundManual(
    ctx: RequestContext,
    input: {
      intentId: string;
      amountCents: number;
      reason: string;
      actor: string;
      refundedOn?: string | undefined;
    },
  ): Promise<AreaActionResult>;
  receipt(
    ctx: RequestContext,
    paymentId: string,
  ): Promise<PaymentReceiptData | null>;
  /** Records that a journal export was made (admin only, by the caller). */
  auditExport(
    ctx: RequestContext,
    eventId: string,
    actor: string,
    details: Record<string, unknown>,
  ): Promise<void>;
  previewMethodChange(
    ctx: RequestContext,
    change:
      | { kind: 'event'; eventId: string; config: Record<string, unknown> }
      | { kind: 'organization'; config: Record<string, unknown> }
      | { kind: 'recipient' },
  ): Promise<MethodChangePreviewResult>;
  /** Writes the audit trail of a confirmed method change and optionally mails affected payers. */
  confirmMethodChange(
    ctx: RequestContext,
    actor: string,
    change:
      | { kind: 'event'; eventId: string; config: Record<string, unknown> }
      | { kind: 'organization'; config: Record<string, unknown> }
      | { kind: 'recipient' },
  ): Promise<void>;
}
