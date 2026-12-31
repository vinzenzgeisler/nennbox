import { z } from 'zod';
import {
  AuthorTranslationsSchema,
  EventContentTranslationsSchema,
  EventLanguagesSchema,
  defaultEventLanguages,
} from './event-languages.js';
import { PassengerModeSchema } from './passenger-mode.js';

export const EventStatusSchema = z.enum([
  'draft',
  'open',
  'closed',
  'completed',
  'archived',
]);
export const EventClassSchema = z
  .object({
    id: z.string().uuid(),
    organizationId: z.string().uuid(),
    eventId: z.string().uuid(),
    name: z.string(),
    translations: AuthorTranslationsSchema.optional(),
    code: z.string(),
    vehicleType: z.enum(['car', 'motorcycle', 'kart', 'other']),
    sortOrder: z.number().int(),
    maxParticipants: z.number().int().positive().nullable(),
    allowsMultipleStarts: z.boolean().optional(),
    minDisplacementCc: z
      .number()
      .int()
      .min(0)
      .max(2147483647)
      .nullable()
      .optional(),
    maxDisplacementCc: z
      .number()
      .int()
      .min(0)
      .max(2147483647)
      .nullable()
      .optional(),
    minYear: z.number().int().min(1).max(2147483647).nullable().optional(),
    maxYear: z.number().int().min(1).max(2147483647).nullable().optional(),
    closed: z.boolean(),
    passengerMode: PassengerModeSchema.default('optional'),
  })
  .strict();
export const EventSchema = z
  .object({
    id: z.string().uuid(),
    organizationId: z.string().uuid(),
    slug: z.string(),
    orgaCodePrefix: z.string().nullable().optional(),
    name: z.string(),
    organizerName: z.string().max(160).nullable().optional(),
    organizerAddress: z.string().max(1000).nullable().optional(),
    arrivalNotes: z.string().max(10000).nullable().optional(),
    paddockNotes: z.string().max(10000).nullable().optional(),
    languages: EventLanguagesSchema.default([...defaultEventLanguages]),
    translations: EventContentTranslationsSchema.optional(),
    startsOn: z.string(),
    endsOn: z.string(),
    status: EventStatusSchema,
    registrationOpensAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
    registrationClosesAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
    openedAt: z.string().datetime({ offset: true }).nullable().optional(),
    closedAt: z.string().datetime({ offset: true }).nullable().optional(),
    archivedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();
export const CreateEventRequest = z
  .object({
    slug: z.string(),
    orgaCodePrefix: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{1,12}$/)
      .nullable()
      .optional(),
    name: z.string(),
    organizerName: z.string().max(160).nullable().optional(),
    organizerAddress: z.string().max(1000).nullable().optional(),
    arrivalNotes: z.string().max(10000).nullable().optional(),
    paddockNotes: z.string().max(10000).nullable().optional(),
    languages: EventLanguagesSchema.optional(),
    translations: EventContentTranslationsSchema.optional(),
    startsOn: z.string(),
    endsOn: z.string(),
    registrationOpensAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
    registrationClosesAt: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
  })
  .strict();
export const EventResponse = EventSchema;
export const PublicEventResponse = EventSchema.extend({
  classes: z.array(EventClassSchema),
}).strict();
export const CreateEventClassRequest = EventClassSchema.omit({
  id: true,
  organizationId: true,
  eventId: true,
})
  // A request that omits the mode keeps the stored one; the response default does not apply.
  .extend({ passengerMode: PassengerModeSchema.optional() })
  .strict();
export const UpdateEventClassRequest =
  CreateEventClassRequest.partial().strict();
