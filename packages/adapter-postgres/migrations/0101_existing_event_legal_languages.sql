-- One-time compatibility backfill for events that predate exact-language readiness.
-- Only narrow the existing offered list; never infer or translate authored text.
-- Keep the DE fallback when no offered language has a complete required set.
-- Future events still use the unchanged DE/EN column default.
WITH supported AS (
  SELECT e.id, COALESCE(
    (SELECT array_agg(offered.language ORDER BY offered.position)
     FROM unnest(e.languages) WITH ORDINALITY AS offered(language, position)
     WHERE NOT EXISTS (
       SELECT 1
       FROM (
         SELECT 'participation' AS key
         UNION
         SELECT term->>'key'
         FROM jsonb_array_elements(e.consent_terms) AS term
         WHERE term->'required' IS DISTINCT FROM 'false'::jsonb
       ) AS required
       WHERE NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(e.consent_terms) AS term
         WHERE term->>'key' = required.key
           AND term->>'language' = offered.language
           AND term->>'text' ~ '[^[:space:]]'
       )
     )), ARRAY['de']::text[]) AS languages
  FROM "event" AS e
)
UPDATE "event" AS e SET languages = supported.languages
FROM supported
WHERE e.id = supported.id AND e.languages IS DISTINCT FROM supported.languages;
