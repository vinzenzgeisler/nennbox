import { z } from 'zod';
import { BookableMethodSchema } from './payments-area.js';

/** Due-date and reminder rule of one event. */
export const PaymentTimingSettingsSchema = z
  .object({
    invoiceBasis: z.enum(['registration', 'admission']),
    dueDays: z.number().int().min(0).max(365),
    dueCap: z.enum(['none', 'registration_close', 'event_start']),
    remindersAutomatic: z.boolean(),
    reminderLevels: z.union([z.literal(1), z.literal(2)]),
    reminderFirstDays: z.number().int().min(0).max(180),
    reminderSecondDays: z.number().int().min(0).max(365),
  })
  .strict()
  .refine(
    (value) =>
      value.reminderLevels === 1 ||
      value.reminderSecondDays > value.reminderFirstDays,
    { message: 'Second reminder must come after the first' },
  );
export type PaymentTimingSettings = z.infer<typeof PaymentTimingSettingsSchema>;
export const defaultPaymentTimingSettings: PaymentTimingSettings = {
  invoiceBasis: 'admission',
  dueDays: 14,
  dueCap: 'registration_close',
  remindersAutomatic: false,
  reminderLevels: 2,
  reminderFirstDays: 5,
  reminderSecondDays: 10,
};

export const PaymentMethodImpactSchema = z
  .object({
    openInvoices: z.number().int(),
    participants: z.number().int(),
    pendingCheckouts: z.number().int(),
    openCashSessions: z.number().int().nonnegative().default(0),
    /** Imported statement lines (#287) that are not booked: open, or booked and reversed since. */
    openBankLines: z.number().int().nonnegative().default(0),
  })
  .strict();
export type PaymentMethodImpact = z.infer<typeof PaymentMethodImpactSchema>;

/** Body of `POST /admin/invoices/:id/payments`. `method` defaults to `manual` for older clients. */
export const BookPaymentRequestSchema = z
  .object({
    amountCents: z.number().int().positive(),
    reason: z.string().trim().min(1).max(1000),
    method: BookableMethodSchema.optional(),
    /** Day the money arrived (default: today). Not in the future. */
    receivedOn: z.iso.date().optional(),
  })
  .strict();
export type BookPaymentRequest = z.infer<typeof BookPaymentRequestSchema>;

export const BulkActionRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('book'),
      invoiceIds: z.array(z.string().uuid()).min(1).max(200),
      method: BookableMethodSchema,
      reason: z.string().trim().min(1).max(1000),
    })
    .strict(),
  z
    .object({
      action: z.literal('remind'),
      invoiceIds: z.array(z.string().uuid()).min(1).max(200),
    })
    .strict(),
]);
export type BulkActionRequest = z.infer<typeof BulkActionRequestSchema>;
export const BulkActionResultSchema = z
  .object({
    results: z.array(
      z
        .object({
          invoiceId: z.string(),
          outcome: z.enum(['done', 'skipped', 'failed']),
          detail: z.string().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export type BulkActionResult = z.infer<typeof BulkActionResultSchema>;
