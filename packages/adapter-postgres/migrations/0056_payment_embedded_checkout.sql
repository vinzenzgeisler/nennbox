-- Embedded checkouts are mounted with a client secret and have no hosted URL.
-- Sessions created before keep the URL they were given; they cannot be resumed.
ALTER TABLE "payment_checkout_session" ALTER COLUMN "url" DROP NOT NULL;
