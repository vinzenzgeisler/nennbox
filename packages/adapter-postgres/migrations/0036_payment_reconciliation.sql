CREATE TABLE payment_statement_import (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  format text NOT NULL CHECK (format IN ('camt053', 'csv')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, event_id) REFERENCES event(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE payment_statement_booking (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  import_id uuid NOT NULL,
  booking_hash text NOT NULL,
  booking_date date NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents <> 0),
  currency text NOT NULL,
  confidence text NOT NULL CHECK (confidence IN ('certain', 'suggested', 'unclear')),
  reason text NOT NULL,
  entry_id uuid,
  registration_group_id uuid,
  payment_kind text CHECK (payment_kind IN ('exact', 'partial', 'overpayment', 'duplicate')),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'ignored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, booking_hash),
  FOREIGN KEY (organization_id, import_id) REFERENCES payment_statement_import(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, entry_id) REFERENCES entry(organization_id, id),
  FOREIGN KEY (organization_id, registration_group_id) REFERENCES registration_group(organization_id, id)
);

CREATE TABLE organization_payment_csv_mapping (
  organization_id uuid PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  mapping jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_statement_booking_import_idx ON payment_statement_booking(organization_id, import_id, created_at);
