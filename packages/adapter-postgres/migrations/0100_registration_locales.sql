ALTER TABLE "registration_form_draft" DROP CONSTRAINT "registration_form_draft_language_check";
--> statement-breakpoint
ALTER TABLE "registration_form_draft" ADD CONSTRAINT "registration_form_draft_language_check" CHECK ("language" in ('de','en','cs','pl'));
--> statement-breakpoint
ALTER TABLE "consent_evidence" DROP CONSTRAINT "consent_evidence_language_check";
--> statement-breakpoint
ALTER TABLE "consent_evidence" ADD CONSTRAINT "consent_evidence_language_check" CHECK ("language" in ('de','en','cs','pl'));
