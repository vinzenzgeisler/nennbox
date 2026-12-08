-- Payment rules and reminder history freeze with the event.
-- event_payment_audit remains writable for journal exports after archival.
SELECT install_archive_guard('event_payment_settings');
SELECT install_archive_guard('invoice_reminder');
