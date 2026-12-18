import { z } from 'zod';
import { participantLocales } from './i18n.js';

export const ParticipantLocaleSchema = z.enum(participantLocales);
export const EventLanguagesSchema = z.array(ParticipantLocaleSchema).min(1).max(4).refine((languages) => new Set(languages).size === languages.length, 'Duplicate event language');

/** Organizer-authored content is never translated or substituted automatically. */
export const AuthorTranslationSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('missing') }).strict(),
  z.object({ status: z.enum(['draft', 'reviewed']), text: z.string().trim().min(1).max(10000) }).strict(),
]);
export const AuthorTranslationsSchema = z.partialRecord(ParticipantLocaleSchema, AuthorTranslationSchema);
export const EventContentTranslationsSchema = z.object({
  name: AuthorTranslationsSchema.optional(),
  arrivalNotes: AuthorTranslationsSchema.optional(),
  paddockNotes: AuthorTranslationsSchema.optional(),
}).strict();
export type AuthorTranslations = z.infer<typeof AuthorTranslationsSchema>;
export type EventContentTranslations = z.infer<typeof EventContentTranslationsSchema>;

/** No UI/system-message fallback is permitted for legal evidence. */
export function hasRequiredLegalTranslations(terms: readonly { key: string; language?: string; text: string; required?: boolean }[], language: string): boolean {
  const requiredKeys = new Set(['participation', ...terms.filter((term) => term.required !== false).map((term) => term.key)]);
  return [...requiredKeys].every((key) => terms.some((term) => term.key === key && term.language === language && Boolean(term.text.trim())));
}
