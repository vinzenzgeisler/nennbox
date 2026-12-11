import { z } from 'zod';

/**
 * Zahlungsbereich (#285): the work area of the treasurer. Amounts are integer
 * cents, dates are ISO strings. Payers are named only by name and contact
 * address; health data and further personal details never appear here.
 */

/** Payment methods an event offers. `onsite` covers cash and card at the event. */
export const paymentMethodKeys = ['transfer', 'online', 'onsite'] as const;
export type PaymentMethodKey = (typeof paymentMethodKeys)[number];

/** How a single ledger row was booked. `manual` is a bank transfer booked before methods were recorded. */
export const ledgerMethods = [
  'manual',
  'transfer',
  'online',
  'cash',
  'card',
] as const;
export const LedgerMethodSchema = z.enum(ledgerMethods);
export type LedgerMethod = z.infer<typeof LedgerMethodSchema>;
/** Methods the office can book by hand. */
export const bookableMethods = ['transfer', 'cash', 'card'] as const;
export const BookableMethodSchema = z.enum(bookableMethods);

export const ActiveMethodsSchema = z
  .object({
    transfer: z.boolean(),
    online: z.boolean(),
    onsite: z.boolean(),
  })
  .strict();
export type ActiveMethods = z.infer<typeof ActiveMethodsSchema>;

export const AcceptanceStatusFilter = z.enum([
  'pending',
  'accepted',
  'waitlisted',
  'rejected',
  'withdrawn',
]);

const Cents = z.number().int();
const Iso = z.string();

export const PaymentOverviewSchema = z
  .object({
    currency: z.string(),
    activeMethods: ActiveMethodsSchema,
    totals: z
      .object({
        invoicedCents: Cents,
        receivedCents: Cents,
        openCents: Cents,
        openCount: z.number().int(),
        overdueCents: Cents,
        overdueCount: z.number().int(),
        refundsOpenCents: Cents,
        refundsOpenCount: z.number().int(),
        refundedCents: Cents,
      })
      .strict(),
    byMethod: z.array(
      z
        .object({
          method: z.enum(['transfer', 'online', 'cash', 'card']),
          cents: Cents,
          count: z.number().int(),
        })
        .strict(),
    ),
    inflow: z.array(z.object({ date: z.string(), cents: Cents }).strict()),
    attention: z
      .object({
        failedRefunds: z.number().int(),
        expiredCheckouts: z.number().int(),
        pendingCheckouts: z.number().int(),
        overdueInvoices: z.number().int(),
        /** Open lines of imported bank statements and lines whose booking was reversed (#287). */
        unassignedBankLines: z.number().int().default(0),
      })
      .strict(),
  })
  .strict();
export type PaymentOverview = z.infer<typeof PaymentOverviewSchema>;

export const PayerSchema = z
  .object({ name: z.string(), email: z.string().nullable() })
  .strict();
export const GroupEntrySchema = z
  .object({
    id: z.string(),
    driverName: z.string(),
    className: z.string(),
    startNumber: z.string().nullable(),
    orgaCode: z.string(),
    acceptanceStatus: z.string(),
  })
  .strict();
export type GroupEntry = z.infer<typeof GroupEntrySchema>;

export const ReminderSummarySchema = z
  .object({
    id: z.string(),
    level: z.number().int(),
    mode: z.enum(['manual', 'automatic']),
    actor: z.string(),
    createdAt: Iso,
  })
  .strict();
export type ReminderSummary = z.infer<typeof ReminderSummarySchema>;

export const ReceivableSchema = z
  .object({
    invoiceId: z.string(),
    eventId: z.string(),
    paymentReference: z.string(),
    status: z.enum(['open', 'partially_paid', 'paid', 'cancelled']),
    payer: PayerSchema,
    entries: z.array(GroupEntrySchema),
    currency: z.string(),
    totalCents: Cents,
    paidCents: Cents,
    openCents: Cents,
    dueAt: Iso.nullable(),
    overdueDays: z.number().int().nullable(),
    methods: z.array(LedgerMethodSchema),
    lastReminder: ReminderSummarySchema.nullable(),
    reminderCount: z.number().int(),
    checkoutPending: z.boolean(),
  })
  .strict();
export type Receivable = z.infer<typeof ReceivableSchema>;

export const ReceivableListSchema = z
  .object({
    items: z.array(ReceivableSchema),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
    summary: z
      .object({ openCents: Cents, overdueCount: z.number().int() })
      .strict(),
    activeMethods: ActiveMethodsSchema,
    /** Whether reminders can include a pay link: online payment is on and the server has a provider. */
    payLinkAvailable: z.boolean(),
  })
  .strict();
export type ReceivableList = z.infer<typeof ReceivableListSchema>;

export const receivableScopes = ['open', 'paid', 'all'] as const;
export const receivableSorts = ['due', 'open', 'payer', 'reference'] as const;

export const JournalKindSchema = z.enum(['payment', 'refund', 'correction']);
export type JournalKind = z.infer<typeof JournalKindSchema>;
export const LedgerRowSchema = z
  .object({
    id: z.string(),
    occurredAt: Iso,
    kind: JournalKindSchema,
    method: LedgerMethodSchema,
    amountCents: Cents,
    currency: z.string(),
    actor: z.string(),
    reason: z.string(),
    reversesPaymentId: z.string().nullable(),
    /** A manual receipt that has not been corrected or refunded can still be reversed. */
    correctable: z.boolean(),
    /** Manual receipt that can still be (partly) given back by bank transfer. */
    refundableCents: Cents,
  })
  .strict();
export type LedgerRow = z.infer<typeof LedgerRowSchema>;

export const JournalRowSchema = LedgerRowSchema.extend({
  invoiceId: z.string(),
  paymentReference: z.string(),
  payerName: z.string(),
}).strict();
export type JournalRow = z.infer<typeof JournalRowSchema>;
export const JournalPageSchema = z
  .object({
    items: z.array(JournalRowSchema),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
    sums: z
      .object({
        receivedCents: Cents,
        refundedCents: Cents,
        correctedCents: Cents,
        netCents: Cents,
      })
      .strict(),
  })
  .strict();
export type JournalPage = z.infer<typeof JournalPageSchema>;

export const ReceivableDetailSchema = z
  .object({
    receivable: ReceivableSchema,
    ledger: z.array(LedgerRowSchema),
    reminders: z.array(ReminderSummarySchema),
    nextReminderLevel: z.number().int().nullable(),
    cancelledAt: Iso.nullable(),
    cancelledReason: z.string().nullable(),
    refundIntent: z
      .object({ id: z.string(), status: z.string() })
      .strict()
      .nullable(),
    /** Providers payments of the invoice that can still be refunded online (id, refundable). */
    onlineRefundable: z.array(
      z
        .object({ providerPaymentId: z.string(), refundableCents: Cents })
        .strict(),
    ),
    activeMethods: ActiveMethodsSchema,
    payLinkAvailable: z.boolean(),
    canBook: z.boolean(),
    canRefund: z.boolean(),
  })
  .strict();
export type ReceivableDetail = z.infer<typeof ReceivableDetailSchema>;

export const RefundQueueStatusSchema = z.enum([
  'planned',
  'executing',
  'failed',
  'done',
]);
export type RefundQueueStatus = z.infer<typeof RefundQueueStatusSchema>;
export const RefundQueueItemSchema = z
  .object({
    id: z.string(),
    invoiceId: z.string(),
    paymentReference: z.string(),
    payer: PayerSchema,
    entryLabel: z.string(),
    trigger: z.enum(['withdrawn', 'rejected', 'late_payment']),
    status: RefundQueueStatusSchema,
    failure: z.string().nullable(),
    percent: z.number().int().nullable(),
    percentOverride: z.number().int().nullable(),
    overrideReason: z.string().nullable(),
    paidOnlineCents: Cents,
    plannedCents: Cents.nullable(),
    refundedCents: Cents,
    currency: z.string(),
    createdAt: Iso,
    updatedAt: Iso,
    canExecute: z.boolean(),
    canMarkManual: z.boolean(),
    canAdjust: z.boolean(),
  })
  .strict();
export type RefundQueueItem = z.infer<typeof RefundQueueItemSchema>;
export const RefundQueueSchema = z
  .object({
    items: z.array(RefundQueueItemSchema),
    providerAvailable: z.boolean(),
  })
  .strict();
export type RefundQueue = z.infer<typeof RefundQueueSchema>;
