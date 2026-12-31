import { z } from 'zod';
import { participantLocales } from './i18n.js';

export const ParticipantLocaleSchema = z.enum(participantLocales);
export const defaultEventLanguages = ['de', 'en'] as const;

/** Configuration vocabulary, not a release gate for participant-facing translations. */
export const EventLanguagesSchema = z
  .array(ParticipantLocaleSchema)
  .min(1)
  .max(participantLocales.length)
  .refine(
    (languages) => new Set(languages).size === languages.length,
    'Duplicate event language',
  );

/** Organizer content is explicit, never filled by system-message fallback. */
export const AuthorTranslationSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('missing') }).strict(),
  z
    .object({
      status: z.enum(['source', 'draft', 'reviewed', 'machine-review-pending']),
      text: z.string().trim().min(1).max(10000),
    })
    .strict(),
]);
export const AuthorTranslationsSchema = z.partialRecord(
  ParticipantLocaleSchema,
  AuthorTranslationSchema,
);
export const EventContentTranslationsSchema = z
  .object({
    name: AuthorTranslationsSchema.optional(),
    arrivalNotes: AuthorTranslationsSchema.optional(),
    paddockNotes: AuthorTranslationsSchema.optional(),
  })
  .strict();
export type AuthorTranslations = z.infer<typeof AuthorTranslationsSchema>;
export type EventContentTranslations = z.infer<
  typeof EventContentTranslationsSchema
>;
