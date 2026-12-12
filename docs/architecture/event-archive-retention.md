# Event archive and retention

A closed event can be completed only after its end date. Completed events can be archived; no reopening is possible. Archives remain findable through the event filter and can supply configuration to the existing previous-event onboarding. Participants, invoices, IDs and consent evidence are never copied.

## Write boundaries

Core event/class operations reject archive edits. PostgreSQL guards reject ordinary writes to event-owned operational data. Event row locks serialize archival with those writes. Export metadata and append-only evidence are not operational edits.

**Statement-level guard.** The guard is an `AFTER` statement trigger with transition tables (`install_archive_guard(table)`): it resolves the distinct set of owning events of all touched rows and takes one ordered `FOR SHARE` per event, so bulk inserts (e.g. campaign recipients) do not pay a lookup per row. New event-owned tables must call `install_archive_guard`; the inventory test fails otherwise.

**System operations.** Retention, hard deletion, tenant purge and person soft-delete bypass the guard with a transaction-local setting (`enableArchiveSystemOp`, `set_config(..., true)`). Only adapter system paths call it; no request-controlled code path does, and it never outlives the transaction.

**Accounting continues.** Operational data is read-only, accounting is not: `invoice_payment`, its audit, checkout sessions, provider events, refund intents/reservations are not guarded, and an archived invoice may change only its payment-derived `status`/`paid_at`. Provider webhooks, manual payments, refunds and corrections are bookable on archived events (HTTP routes `/admin/invoices/*`, `/admin/payments/*` are exempt from the archive preflight). A late provider payment writes an `event_lifecycle_audit` row `late_payment_booked`. Starting a new online checkout on an archived event is rejected.

**Driver portal.** Requests and redemption on archived events are no-ops answered exactly like unknown addresses/links (decided before any write). Revoking a session/link (`revoked_at` only) and the logout audit row are exempt from the guard because they are security operations.

## Lock order

One order everywhere: **event row (`FOR SHARE`, via `event-write-guard.ts`) first, then invoice, then entry/group/passenger rows.** Retention takes the event (`FOR NO KEY UPDATE`) first as well. Writers that start from an entry/group/token resolve the event with a plain read and lock it before their first row lock (`lockWritableEventOfEntry`, `lockWritableEventOfGroup`, `lockEventShared`). The event lock is never held across external (provider) I/O: refund execution takes no event lock at all (accounting is exempt from the archive). A child-first writer (entry lock, then an event guard) deadlocks with retention (`40P01`); `event-lock-order.integration.test.ts` reproduces that and verifies the converted writers. `retryOnConflict` remains the safety net.

## Mandatory retention

Participant policy defaults to 12 calendar months after event end, configurable only as integer 3–36 months. Core and database enforce the bounds; there is no off/null/zero option. Calendar arithmetic clamps month ends. Health erasure is independent at event end + 14 days. The preview endpoint returns the same calendar planner used by execution, dates, completed-phase timestamps and category counts, without changing data.

An hourly production worker claims each tenant/event using a transactional row lock with SKIP LOCKED. A tenant-wide transaction advisory claim serializes detachment and orphan redaction across different events and hard deletion. Phase markers commit with redaction, so crashes roll back and replay is idempotent. Discovery is independent of archive status and includes disabled organizations; Community restricts discovery to its configured organization. Object deletion has durable tenant-scoped tombstones, expiring leases and fencing tokens. Missing storage does not prevent database redaction.

The shared health eraser redacts group health, pending/decided requests, history and stored mail values. Drafts are expired and passenger emergency contacts cleared. Health collection in submissions/drafts continues to require the existing versioned consent. Participant-requested health erasure remains possible in archives.

## Participant access credentials

The existing hourly tenant-bound retention task also removes expired personal
mail tokens, step-up codes, pending address confirmations and portal sessions.
This cleanup does not depend on an event reaching its participant-retention
deadline; live credentials and other tenants remain untouched. Challenge state
lives on its session, while value-free security audit records follow the existing
participant deadline. Office revocation actor references are anonymized there.
No additional scheduler or job framework is introduced (ADR 0004).

Deleting a session cascades its codes and pending address confirmations; audit references remain. Unexpired credentials are untouched by this cleanup (even when revoked), but the participant-erasure phase removes every credential for its event. Participant erasure replaces office actor references with `retention`, matching other operational audits.

## Data categories

After the personal deadline, contacts, addresses, licences, custom answers, drafts, passenger data, portal credentials, documents, messages and data-change values are removed. Expired entries are detached onto anonymous people/vehicles. Original records still needed by another event remain unchanged; orphan originals are redacted. Audits retain pseudonymous references without participant values. Physical files and email attachments are queued for resumable deletion.

Invoices and numeric payment postings remain. Payer name/address comes from the immutable invoice-recipient snapshot taken at issuance and is isolated in a restricted accounting identity store, retained ten years from year end. Linkable provider identifiers and payment references expire on that same schedule. No operational participant API reads it. Sent financial correspondence is isolated for six years from year end with an explicit financial-variable whitelist; health and free-text reasons are excluded. The worker expires both legal personal-data stores independently of participant discovery. Health data is never a legal accounting exception; numeric ledgers remain after identity expiry.

## Exports and hard deletion

CSV queueing/history/downloads are admin-only, enforced by HTTP and the core queue use case. Existing artifact history remains the job history. Durable lifecycle evidence adds export request/download records with tenant-salted hashed actor references, surviving artifact cleanup.

Hard deletion requires an administrator and the exact persisted event name. The transaction locks the event and groups before checking invoices; even unpaid/cancelled invoices prevent deletion. File tombstones are persisted before cascades and orphan personal records redacted. Lifecycle evidence deliberately has no event FK and survives deletion.

## Boundaries

This covers the Community event portion of #17, not organization-wide encrypted exports/offboarding, provider offboarding or backup rewriting. Backups expire through the operator's protected backup policy. Rerun retention before exposing a restored installation. Legal assumptions and backup/version expiry procedures are documented in [self-hosting privacy](../self-hosting/privacy.md). Independent data-protection review is required before landing.
