# Architecture audit — 2026-12-05

## Scope and evidence boundary

All six public ADRs were read in full, together with the repository/module map,
coupling inventory, CI release contract, artifact contract, authentication notes,
workspace manifests, dependency rules, module guards, authentication transport and
API/worker composition. The source snapshot is public `origin/main`,
`67d92704205042bc27e4a697d574789d462f8ac1`. Source line references below refer
to that immutable snapshot, before these documentation corrections.

This is a documentation accuracy review, not a new architecture decision,
implementation, penetration test or production-readiness assessment. Private
implementation details and deployment inventory are outside this public report.
Source and test definitions show what exists; they do not prove passing runs,
supported releases, production operation or complete edition parity.

## Six-ADR review

### ADR 0001 — editions, shared core and deployment modes

**High confidence.** The predecessor MSC split and missing organization model in
the original context are historical. The blanket pending-implementation scope and
inactive-matrix claim were stale: shared factories exist in
`packages/api/src/product.ts:176` and `packages/worker/src/product.ts:103`;
`.github/workflows/ci.yml:184–212` defines both core mode jobs.
The original follow-up list remains the release obligation, not a list of wholly
absent source. Mandatory OIDC is amended by ADR 0006. Website location is not
evidence of authoritative deployment. No operational readiness is inferred.

### ADR 0002 — repository and package boundaries

**High confidence.** The clean rebuild and public/private ownership decisions
remain useful. The dependency table omitted app → UI, API/worker assembly →
adapters/artifacts and the artifacts package
(`packages/app/package.json:18–19`, API/worker manifests).
**Unresolved deviation:** `packages/core/package.json:15–16` declares contracts
and `packages/core/src/providers.ts:2` imports it, despite the accepted no-product-
dependency row. `.dependency-cruiser.cjs:10–25` permits core/contracts coupling.
[#293](https://github.com/vinzenzgeisler/nennbox/issues/293) explicitly requires
review of this deviation; documentation does not accept an exception or relax it.

Community Compose is at the repository root, not `deploy/community/`.
`docs/self-hosting/` and release workflows exist. Tooling decisions listed as open
are resolved by ADR 0003; the license decision remains separate (#68).
Claims that no private runtime exists are removed rather than replaced with
private implementation details.

### ADR 0003 — HTTP, jobs and database tooling

**High confidence for implemented buffering and version ranges; medium-high for
absence of OpenAPI generation in the inspected scope.** Hono, Graphile Worker and
Drizzle are present in the relevant manifests. Current upload handlers parse
multipart bodies and buffer `arrayBuffer()` bytes:
`packages/api/src/routes/documents.ts:223–244` and
`packages/api/src/routes/registration-assets.ts:165–173`. Streaming/direct-upload
behavior remains a target, not a current guarantee. No OpenAPI generation was
found in the inspected API, scripts or manifests; this is a bounded search finding.

Graphile Worker uses `^0.16.6` in root/worker manifests, not exact manifest pinning;
Drizzle is exactly pinned in `packages/adapter-postgres/package.json:13,18`.
Lockfile resolution is distinct from an exact manifest constraint.
**RLS remains unimplemented (high confidence within the inspected adapter).**
The original ADR's transaction/RLS paragraph overstated current enforcement.
`packages/adapter-postgres/src/database-service.ts:41–52` provides
`withOrganizationTransaction`, which sets `app.organization_id` only for callers
using that helper. No `CREATE POLICY` or `ENABLE ROW LEVEL SECURITY` was found in
the adapter source or migrations. Present isolation is organization-scoped query
filtering (for example `packages/adapter-postgres/src/events.ts:63–90`), composite
tenant foreign keys (`packages/adapter-postgres/src/schema/entries.ts:127–135`)
and two-organization integration assertions. These are not RLS enforcement.
Per-transaction tenant context and RLS remain the accepted target (#2/#3), not a
completed protection.

Tenant-owned jobs need the organization envelope. Deployment-wide staff delivery
and cleanup are documented exceptions (`packages/worker/src/product.ts:100–101,230–239`;
[authentication notes](builtin-authentication.md)).

### ADR 0004 — event modules and capabilities

**High confidence.** Manifest/public access documentation omitted `publicPath`.
`packages/core/src/modules-registry.ts:209–215` permits only safe archived GETs;
`packages/api/src/modules.ts:181–211` resolves public context and availability,
distinct from member/admin guards.

**Unresolved implementation gap:** API startup rejects a missing installer and
installed-but-undeclared routes, but does not check every declared route against
installed handlers when an installer exists (`packages/api/src/modules.ts:160–179`).
Worker checking is bidirectional (`packages/worker/src/modules.ts:44–49`).
[#295](https://github.com/vinzenzgeisler/nennbox/issues/295) retains the required
API completeness follow-up; this correction does not implement it.

The single-indexed-lookup performance claim is unsupported:
`packages/core/src/modules-access.ts:192–195` evaluates organization and event
state, and `:128–145` calls the entitlement hook per module per evaluation.
Generic deployment extension hooks are not automatically event modules.
[#295](https://github.com/vinzenzgeisler/nennbox/issues/295) also requires evidence
before new event/UI/retention contracts: existing outbox hooks are not necessarily
a public module event bus, and event-module protection does not automatically
cover every future module-owned table. No new contracts are accepted by this audit.

### ADR 0005 — shared product composition

**High confidence.** The API/worker factory decision is substantiated by
`packages/api/src/product.ts:176` and `packages/worker/src/product.ts:103`.
Common assembly is not a claim that every optional provider is enabled, that the
editions have feature parity, or that browser acceptance passed. Optional staff
auth configuration is visible at `packages/api/src/product.ts:97,198–215`.
Built-in authentication notes still record Cloud session-context integration as
incomplete. Tenant-owned job wording excludes deployment-wide auth/scheduler work.

### ADR 0006 — built-in authentication and scoped grants

**High confidence.** Owner authorization on 2026-11-29 accepted the Keycloak
replacement decision; the previous Proposed label was misleading. Acceptance is
not completion. Community email-code sign-in, sessions, invitations and setup are
implemented; activation is configured, not unconditional
(`docker-compose.yml:30–31`,
`packages/api/src/product.ts:97,198–215`).

Legacy bearer authentication still takes precedence
(`packages/api/src/staff-auth.ts:40–56`). Cloud session integration,
privilege-change rotation, passkeys, device management, optional passwords and
server-side OIDC linking remain incomplete:
[implementation status](builtin-authentication.md#verification-and-remaining-slices),
[#248](https://github.com/vinzenzgeisler/nennbox/issues/248).
Reserved event/class grant scopes must not be presented as implemented scoped
authorization. Target security requirements remain obligations, not weakened
descriptions of incomplete code.

## Cross-document corrections and unresolved evidence

- The README omitted ADR 0005; the [ADR index](../adr/README.md) now lists all six
  records, their status and amendment relationships.
- The [coupling inventory](current-couplings.md) is a preserved historical MSC
  snapshot, not current NENNBOX debt. Its original evidence is not rewritten.
- The [repository map](repository-module-map.md), [artifact contract](../release/artifact-contract.md)
  and [CI release contract](ci-coverage.md) must not repeat mutable absence claims
  or publish private implementation inventories.
- These ADRs cover distinct decisions; they are not duplicates. Repeated mutable
  status was the source of drift. Prefer links to bounded evidence over duplicated
  status inventories.
- [Design documentation](../design/README.md) describes explicitly gated local
  prototypes. `packages/app/src/App.tsx:25–52` still gates those previews; this
  does not establish that production onboarding/registration has no backend.
- CI definitions do not prove exact-candidate success or all mandatory matrix
  assertions. Release support, upgrade/restore evidence, production deployment,
  authoritative website source and full auth parity require separate evidence.
- Resolve core/contracts deviation in #293, module contract/enforcement gaps in
  #295, and outstanding authentication requirements in #248 before describing
  those specific requirements as complete.

## Verification of this correction

Only Markdown documentation is changed. Local documentation validators and the
repository's normal pre-push gate must pass without bypass. The PR's exact head
must have green CI before handoff; workflow definitions or this report alone
are not run evidence. This report records no merge or deployment.
