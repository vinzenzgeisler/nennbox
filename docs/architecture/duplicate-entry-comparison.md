# Duplicate entry comparison (#419, Community 1.0)

The warning in “Was fehlt” opens a comparison; multiple matches retain a partner chooser. The shared UI RecordComparison stacks complete records below 700 px. BottomSheet size=wide centers the desktop dialog. The component is demonstrated in /components. No feature CSS or merge logic is added.

“Keep both (not a duplicate)” dismisses exactly one unordered pair. UUIDs are canonicalized and sorted. dismissed_duplicate_pair has an organization/event/pair primary key, same-event composite entry FKs, RLS using app.organization_id, and the existing archive guard. The transaction locks both active entries in ID order, inserts idempotently and appends an internal history note to each entry exactly once. No money, documents, messages or entry data are transferred. Cancellation merely triggers the current entry’s existing permitted workflow action and confirmation.

## Defensive review

- Read: entry:read required; both tenant-scoped entry reads must match the path event and verified organization before message counts are read (routes/duplicate-pairs.ts).
- Write: entry:inspect required at HTTP and repository boundaries. Both active entries must match the verified organization and supplied event; mismatches return 404. Same-entry pairs are rejected.
- Database: composite FKs prevent cross-tenant/event links; canonical ordering prevents reverse duplicates; RLS rejects non-owner access without the configured organization; the archive guard protects direct writes too.
- Projection: only duplicatePerson warnings for this pair are suppressed. A third conflicting entry remains warned; vehicle and start-number conflicts remain unchanged.
- Summary messages count the existing registration-group email outbox, using organization/event predicates on both entries and mail.

Tests: core duplicate-pairs (canonicalization, exact pair, third neighbour), adapter duplicate-pairs.integration (persistence, reverse/idempotent calls, permissions, foreign tenant/event, history and both-direction projection), API duplicate-pairs (permission and foreign-event 404), UI RecordComparison and EntryDuplicateCompare (differences, actions, failures), Playwright duplicate-compare.spec.ts (real paired data, desktop/phone, keep both, existing cancellation confirmation).

Community 1.1 (slice 2) owns actual merge decisions, data reassignment and undo; none is part of this implementation.

### Defensive acceptance evidence

| Boundary | Result | Implementation | Regression |
| --- | --- | --- | --- |
| Read permission and tenant/event match | fulfilled | packages/api/src/routes/duplicate-pairs.ts:24–41 | packages/api/src/duplicate-pairs.test.ts:79–119 |
| Inspect permission; both active entries in same organization/event | fulfilled | packages/adapter-postgres/src/duplicate-pairs.ts:12–31 | packages/adapter-postgres/src/duplicate-pairs.integration.test.ts:22 |
| Canonical unordered key and exactly-once history under reversed concurrent requests | fulfilled | packages/adapter-postgres/src/duplicate-pairs.ts:14–54 | packages/adapter-postgres/src/duplicate-pairs.integration.test.ts:22 |
| Non-owner RLS read/write denial, direct archived-event mutation denial, invalidation signal | fulfilled | packages/adapter-postgres/migrations/0094_dismissed_duplicate_pairs.sql:11–20 | packages/adapter-postgres/src/duplicate-pair-test-support.ts:7 |

The independent read-only review found no blocking issue. Its UUID-casing finding was fixed at parameter parsing and covered by an additional HTTP test. Vehicle and start-number warnings have explicit preservation assertions; they are not pair-dismissed. Schema metadata was generated in this worktree only; a subsequent drizzle-kit generation reports no schema changes.
