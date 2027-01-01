CREATE TABLE staff_session_policy (
  organization_id uuid PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  idle_timeout_hours integer NOT NULL DEFAULT 168,
  absolute_timeout_days integer NOT NULL DEFAULT 30,
  CONSTRAINT staff_session_policy_idle_check CHECK (idle_timeout_hours IN (12,24,168,720)),
  CONSTRAINT staff_session_policy_absolute_check CHECK (absolute_timeout_days BETWEEN 1 AND 90)
);
--> statement-breakpoint
ALTER TABLE staff_session ADD COLUMN remember_me boolean NOT NULL DEFAULT true;
