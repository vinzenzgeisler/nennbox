# Event archive and retention

A closed event can be completed only after its end date. Completed events can be archived; no reopening is possible. Archives remain findable through the event filter and can supply configuration to the existing previous-event onboarding. Participants, invoices, IDs and consent evidence are never copied.

## Write boundaries

Core event/class operations reject archive edits. PostgreSQL guards reject ordinary writes to event-owned operational data. Event row locks serialize archival with those writes. Server-owned erasure and hard deletion set a transaction-local maintenance context; HTTP bodies cannot set it. Export metadata and append-only evidence are not operational edits.

## Mandatory retention

Participant policy defaults to 12 calendar months after event end, configurable only as integer 3–36 months. Core and database enforce the bounds; there is no off/null/zero option. Calendar arithmetic clamps month ends. Health erasure is independent at event end + 14 days. The preview endpoint returns the same calendar planner used by execution, dates, completed-phase timestamps and category counts, without changing data.

An hourly production worker claims each tenant/event using a transactional row lock with SKIP LOCKED. A tenant-wide transaction advisory claim serializes detachment and orphan redaction across different events and hard deletion. Phase markers commit with redaction, so crashes roll back and replay is idempotent. Discovery is independent of archive status and includes disabled organizations; Community restricts discovery to its configured organization. Object deletion has durable tenant-scoped tombstones, expiring leases and fencing tokens. Missing storage does not prevent database redaction.

The shared health eraser redacts group health, pending/decided requests, history and stored mail values. Drafts are expired and passenger emergency contacts cleared. Health collection in submissions/drafts continues to require the existing versioned consent. Participant-requested health erasure remains possible in archives.

## Data categories

After the personal deadline, contacts, addresses, licences, custom answers, drafts, passenger data, portal credentials, documents, messages and data-change values are removed. Expired entries are detached onto anonymous people/vehicles. Original records still needed by another event remain unchanged; orphan originals are redacted. Audits retain pseudonymous references without participant values. Physical files and email attachments are queued for resumable deletion.

Invoices and numeric payment postings remain. Payer name/address comes from the immutable invoice-recipient snapshot taken at issuance and is isolated in a restricted accounting identity store, retained ten years from year end. Linkable provider identifiers and payment references expire on that same schedule. No operational participant API reads it. Sent financial correspondence is isolated for six years from year end with an explicit financial-variable whitelist; health and free-text reasons are excluded. The worker expires both legal personal-data stores independently of participant discovery. Health data is never a legal accounting exception; numeric ledgers remain after identity expiry.

## Exports and hard deletion

CSV queueing/history/downloads are admin-only, enforced by HTTP and the core queue use case. Existing artifact history remains the job history. Durable lifecycle evidence adds export request/download records with tenant-salted hashed actor references, surviving artifact cleanup.

Hard deletion requires an administrator and the exact persisted event name. The transaction locks the event and groups before checking invoices; even unpaid/cancelled invoices prevent deletion. File tombstones are persisted before cascades and orphan personal records redacted. Lifecycle evidence deliberately has no event FK and survives deletion.

## Boundaries

This covers the Community event portion of #17, not organization-wide encrypted exports/offboarding, provider offboarding or backup rewriting. Backups expire through the operator's protected backup policy. Rerun retention before exposing a restored installation. Legal assumptions and backup/version expiry procedures are documented in [self-hosting privacy](../self-hosting/privacy.md). Independent data-protection review is required before landing.
