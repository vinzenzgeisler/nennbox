ALTER TABLE "event_class" ADD COLUMN "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "languages" text[] DEFAULT ARRAY['de','en']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_languages_check" CHECK (
  array_ndims("event"."languages") = 1
  AND cardinality("event"."languages") BETWEEN 1 AND 4
  AND array_position("event"."languages", NULL) IS NULL
  AND "event"."languages" <@ ARRAY['de','en','cs','pl']::text[]
  AND cardinality("event"."languages") =
    (CASE WHEN 'de' = ANY("event"."languages") THEN 1 ELSE 0 END +
     CASE WHEN 'en' = ANY("event"."languages") THEN 1 ELSE 0 END +
     CASE WHEN 'cs' = ANY("event"."languages") THEN 1 ELSE 0 END +
     CASE WHEN 'pl' = ANY("event"."languages") THEN 1 ELSE 0 END)
);