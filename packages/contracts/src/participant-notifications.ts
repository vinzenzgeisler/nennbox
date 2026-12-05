import { z } from 'zod';

export const participantNotificationKeys = [
  'accepted',
  'rejected',
  'payment-received',
  'refund',
  'document-rejected',
  'waitlist-promoted',
  'payment-reminder-1',
  'payment-reminder-2',
  'payment-methods-changed',
] as const;
export const participantNotificationVariables = [
  'portalUrl',
  'eventName',
  'recipientName',
  'reason',
  'amount',
  'dueDate',
  'paymentReference',
  'paymentInfo',
] as const;
const placeholders = new Set<string>(participantNotificationVariables);
const copy = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(
      (value) =>
        [...value.matchAll(/{{\s*([^{}]+?)\s*}}/g)].every((match) =>
          placeholders.has(match[1]!),
        ),
      'Unknown template variable',
    );
export const ParticipantNotificationTemplateSchema = z
  .object({
    enabled: z.boolean(),
    subject: copy(200).refine(
      (value) => !/[\r\n]/.test(value),
      'Subject must be one line',
    ),
    text: copy(20000),
  })
  .strict();
const localized = z
  .object({
    de: ParticipantNotificationTemplateSchema,
    en: ParticipantNotificationTemplateSchema,
  })
  .strict();
export const ParticipantNotificationSettingsSchema = z
  .object({
    accepted: localized,
    rejected: localized,
    'payment-received': localized,
    refund: localized,
    'document-rejected': localized,
    'waitlist-promoted': localized,
    'payment-reminder-1': localized,
    'payment-reminder-2': localized,
    'payment-methods-changed': localized,
  })
  .strict();
export type ParticipantNotificationKey =
  (typeof participantNotificationKeys)[number];
export type ParticipantNotificationTemplate = z.infer<
  typeof ParticipantNotificationTemplateSchema
>;
export type ParticipantNotificationSettings = z.infer<
  typeof ParticipantNotificationSettingsSchema
>;
