import { check, jsonb, text, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type {
  ParticipantLocale,
  EventContentTranslations,
} from '@nennbox/contracts';

export const eventLanguageColumns = {
  languages: text('languages')
    .array()
    .$type<ParticipantLocale[]>()
    .notNull()
    .default(sql`ARRAY['de','en']::text[]`),
  translations: jsonb('translations')
    .$type<EventContentTranslations>()
    .notNull()
    .default({}),
  consentTerms: jsonb('consent_terms')
    .$type<
      Array<{
        key: string;
        version: string;
        language: ParticipantLocale;
        text: string;
        hash: string;
        required?: boolean;
      }>
    >()
    .notNull()
    .default([]),
};

/** Reject unknown, duplicate, NULL and multidimensional language lists at the DB boundary. */
export const eventLanguagesCheck = (languages: AnyPgColumn) =>
  check(
    'event_languages_check',
    sql`
  array_ndims(${languages}) = 1
  AND cardinality(${languages}) BETWEEN 1 AND 4
  AND array_position(${languages}, NULL) IS NULL
  AND ${languages} <@ ARRAY['de','en','cs','pl']::text[]
  AND cardinality(${languages}) =
    (CASE WHEN 'de' = ANY(${languages}) THEN 1 ELSE 0 END +
     CASE WHEN 'en' = ANY(${languages}) THEN 1 ELSE 0 END +
     CASE WHEN 'cs' = ANY(${languages}) THEN 1 ELSE 0 END +
     CASE WHEN 'pl' = ANY(${languages}) THEN 1 ELSE 0 END)
`,
  );
