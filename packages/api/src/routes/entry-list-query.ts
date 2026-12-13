import { z } from 'zod';

export function parseEntryListQuery(url: string) {
  return z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
      eventId: z.string().uuid().optional(),
      classId: z.string().uuid().optional(),
      acceptanceStatus: z
        .string()
        .regex(/^[a-z][a-z0-9_-]{0,63}$/)
        .optional(),
      verificationStatus: z.enum(['unverified', 'verified']).optional(),
      paymentStatus: z
        .enum([
          'open',
          'partially_paid',
          'paid',
          'not_required',
          'not_relevant',
          'outstanding',
        ])
        .optional(),
      missingDocuments: z.literal('true').optional(),
      pendingChanges: z.literal('true').optional(),
      waiverReceived: z.enum(['true', 'false']).optional(),
      search: z.string().trim().max(120).optional(),
      sort: z
        .enum([
          'createdAt',
          'requestedStartNumber',
          'acceptanceStatus',
          'verificationStatus',
        ])
        .default('createdAt'),
      direction: z.enum(['asc', 'desc']).default('desc'),
    })
    .strict()
    .safeParse(Object.fromEntries(new URL(url).searchParams));
}
