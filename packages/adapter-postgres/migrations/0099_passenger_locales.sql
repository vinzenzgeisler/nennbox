ALTER TABLE "entry_passenger" DROP CONSTRAINT "entry_passenger_language_check";
--> statement-breakpoint
ALTER TABLE "entry_passenger" ADD CONSTRAINT "entry_passenger_language_check" CHECK ("language" in ('de','en','cs','pl'));
--> statement-breakpoint
ALTER TABLE "registration_group" DROP CONSTRAINT "registration_group_language_check";
--> statement-breakpoint
ALTER TABLE "registration_group" ADD CONSTRAINT "registration_group_language_check" CHECK ("language" is null or "language" in ('de','en','cs','pl'));
--> statement-breakpoint
ALTER TABLE "email_outbox" DROP CONSTRAINT "email_outbox_locale_check";
--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_locale_check" CHECK ("locale" in ('de','en','cs','pl'));
