import { z } from 'zod';

export const defaultParticipantMemoryRetention = {
  defaultDays: 730,
  minimumDays: 365,
  maximumDays: 1095,
};
/** Display choices only; the persistence/API contract remains days. */
export const participantMemoryRetentionOptions = [
  { months: 12, days: 365 },
  { months: 18, days: 548 },
  { months: 24, days: 730 },
  { months: 30, days: 913 },
  { months: 36, days: 1095 },
] as const;
const retentionDaysSchema = z
  .number()
  .int()
  .min(defaultParticipantMemoryRetention.minimumDays)
  .max(defaultParticipantMemoryRetention.maximumDays);
export const ParticipantMemorySettingsSchema = z.object({
  enabled: z.boolean(),
  retentionDays: retentionDaysSchema.nullable(),
  effectiveRetentionDays: retentionDaysSchema,
  bounds: z.object({
    defaultDays: z.number().int().positive(),
    minimumDays: z.number().int().positive(),
    maximumDays: z.number().int().positive(),
  }),
  storedParticipants: z.number().int().nonnegative(),
});
export type ParticipantMemorySettings = z.infer<
  typeof ParticipantMemorySettingsSchema
>;

const preview = z.object({ key: z.string(), preview: z.string() });
const consent = z.object({
  granted: z.boolean(),
  grantedAt: z.string().nullable(),
  wordingVersion: z.string(),
  terms: z.object({ de: z.string(), en: z.string() }),
});
export const ParticipantMemoryViewSchema = z.object({
  consent,
  offer: z
    .object({
      source: z.object({
        eventName: z.string(),
        eventStartsOn: z.string(),
        capturedAt: z.string(),
      }),
      driver: z.array(preview),
      vehicles: z.array(
        z.object({
          id: z.string().uuid(),
          label: z.string(),
          fields: z.array(preview),
        }),
      ),
      documents: z.array(
        z.object({
          id: z.string().uuid(),
          typeKey: z.string(),
          typeName: z.string(),
          fileName: z.string(),
          validUntil: z.string(),
        }),
      ),
    })
    .nullable(),
});
export const ParticipantMemoryManagementSchema = z.object({
  consent,
  retentionDays: z.number().int().positive(),
  vehicles: z.array(
    z.object({
      id: z.string().uuid(),
      label: z.string(),
      description: z.string(),
    }),
  ),
});
export type ParticipantMemoryView = z.infer<typeof ParticipantMemoryViewSchema>;
export type ParticipantMemoryManagement = z.infer<
  typeof ParticipantMemoryManagementSchema
>;
