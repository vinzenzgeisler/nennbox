-- Existing events keep today's behaviour (waiver counted as open in advance);
-- only events created from now on default to on-site collection.
ALTER TABLE "event" ADD COLUMN "waiver_mode" text DEFAULT 'advance' NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ALTER COLUMN "waiver_mode" SET DEFAULT 'on_site';--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_waiver_mode_check" CHECK ("event"."waiver_mode" in ('on_site','advance','off'));
