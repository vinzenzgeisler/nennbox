import { z } from 'zod';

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
