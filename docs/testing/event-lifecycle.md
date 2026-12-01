# Event lifecycle

The setup form edits optional Nennbeginn/Nennschluss. Times are displayed in the
administrator's browser time zone (shown alongside the inputs) and sent as
offset-qualified instants. Winter/summer offsets are calculated for the selected
date. Nonexistent daylight-saving times are rejected. Unchanged persisted instants
retain their original offset, including the repeated autumn hour. A newly entered
ambiguous autumn time uses the browser's earlier occurrence.

Registration starts inclusively and ends exclusively: at Nennschluss no public
form, upload, draft save or submission is accepted. Public entry points enforce
the deadline independently of status materialization. Event list/detail reads
materialize elapsed open events as closed within the current organization;
closedAt records the deadline, not the later read time. No scheduler is required.
A legacy event without a deadline remains open until manually closed.

The existing event:write permission controls lifecycle changes. Opening and
reopening retain the existing class/price/participation-terms prerequisites.
A closed event can reopen after an expired deadline is extended or removed.
Completion is a distinct, terminal state (completed), reached from closed only
with explicit confirmation in the UI. No reopening or archive control is provided
for completed events. New archiving functionality belongs to #17; the legacy
closed -> archived API remains unchanged. Reopening checks the persisted cutoff
atomically in the SQL update using the database wall clock, including after lock
waits, rather than relying only on the preflight read.
Invalid, duplicate and concurrent transitions return HTTP 409 with an explanation;
missing events remain 404 and missing write permissions remain 403.

Overview queries work for all existing event states and retain their tenant
predicate. No entries produces the normal empty state even when classes exist;
transport/authorization failures retain the retry/error UI. An existing event
without registration-form overrides returns an empty patch, while unknown or
foreign events remain 404.

## Verification

Focused source-based tests (single worker, no database/browser stack):

```sh
npx vitest run --maxWorkers=1 --no-file-parallelism packages/core/src/event.test.ts packages/api/src/events.test.ts packages/api/src/role-write-permissions.test.ts packages/app/src/features/event-setup packages/app/src/features/overview/AdminOverview.test.tsx packages/app/src/AdminApplication.test.tsx packages/adapter-postgres/src/event-transition.test.ts
```

The completion UI tests cover cancel, explicit confirmation, duplicate-click
prevention and conflicts. The source-based SQL test verifies that row locking
precedes the cutoff update and retains tenant/status predicates.

With a dedicated migrated test database, also run
event-lifecycle.integration.test.ts and event-overview.integration.test.ts.
The lifecycle test covers persisted cutoff, stale-read reopening rejection,
exact public cutoff, legacy no-deadline
events, reopening/completion, optimistic conflicts, default form overrides and
organization isolation. Standard repository pre-push gates still apply.

Lead acceptance on a fresh Community deployment: create/save/reload a window in a
non-UTC zone; compare the public cutoff instant; close/reopen; complete; verify
draft/closed empty overview and genuine network failure; repeat with a non-admin.
Verify at the design's tablet/mobile widths. This document is not a claim that
browser or database acceptance has already run.

Migration 0057 is allocated separately from the concurrent Stripe migration 0056.
When integrating both lanes, retain both journal entries and regenerate the 0057
snapshot on the combined schema; this branch's snapshot is based on main's 0055.
Lifecycle reserves 0057; the auth lane must
use 0058 or later. Do not apply 0057 before integrating 0056: Drizzle's timestamp
ordering would otherwise skip the earlier Stripe migration on that database.
