import { z } from 'zod';

/** "Up to `daysBefore` days before the event, give back `percent` %" per tier. */
export const RefundPolicySchema = z
  .object({
    enabled: z.boolean(),
    tiers: z
      .array(
        z
          .object({
            daysBefore: z.number().int().min(0).max(730),
            percent: z.number().int().min(0).max(100),
          })
          .strict(),
      )
      .max(6),
    rejectedPercent: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (policy) =>
      new Set(policy.tiers.map((tier) => tier.daysBefore)).size ===
      policy.tiers.length,
    { message: 'Duplicate refund tier' },
  );
export const onlinePaymentMethods = ['card', 'paypal', 'klarna'] as const;

/**
 * Stored settings of earlier versions: "SEPA direct debit" was a selectable
 * method and "online payment enabled" was implied by a non-empty method list.
 * The dropped method is ignored; a list that still names a method keeps online
 * payment on (restricted to that list), so no club loses a working setup.
 */
function readLegacyPayments(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { onlineMethods, onlineEnabled, ...rest } = value as Record<
    string,
    unknown
  >;
  if (!Array.isArray(onlineMethods)) return value;
  const methods = onlineMethods.filter((method) => method !== 'sepa_debit');
  return {
    ...rest,
    onlineMethods: methods,
    onlineEnabled:
      typeof onlineEnabled === 'boolean' ? onlineEnabled : methods.length > 0,
  };
}

/**
 * `onlineEnabled` switches online payment on. `onlineMethods` is an optional
 * restriction: empty means the payment provider's own dashboard decides which
 * methods the checkout offers, a non-empty list limits the checkout to them.
 */
export const PaymentsConfigSchema = z.preprocess(
  readLegacyPayments,
  z
    .object({
      onlineEnabled: z.boolean(),
      onlineMethods: z.array(z.enum(onlinePaymentMethods)).max(3),
      bankTransfer: z.boolean(),
      /** Cash or card at the event. Not an online method: no pay link, booked by the office. */
      onSite: z.boolean().optional(),
      refundPolicy: RefundPolicySchema.optional(),
      checkoutLifetimeMinutes: z.number().int().min(30).max(1440).optional(),
    })
    .strict(),
);
