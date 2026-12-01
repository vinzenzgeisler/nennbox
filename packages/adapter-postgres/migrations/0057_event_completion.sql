ALTER TABLE "event" DROP CONSTRAINT "event_status_check";
--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_status_check"
  CHECK ("status" in ('draft','open','closed','completed','archived'));
