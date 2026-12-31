# ADR 0007: Event-scoped membership grants

- Status: Accepted (owner decision 2026-12-30, #444); implementation slice 2
- Date: 2026-12-31
- Amends: ADR 0006 §5; related: ADR 0004, Core contracts #54/#55/#58

## Decision

Community 1.0 supports an invitation to either the whole organization plus one
canonical role, or explicitly selected events plus that role. Roles and their
permission sets are unchanged. Scope restricts authority; it never creates a new
permission. Class grants remain reserved and fail closed. Identity and sign-in do
not themselves grant access. One membership per organization/identity remains the
invariant; inviting an existing member neither widens nor replaces their grant.

## Additive data model

Existing memberships retain scope_kind=organization and scope_id=NULL. Event
memberships use the reserved scope_kind=event and scope_id as a compatibility
anchor; membership_event_scope stores the authoritative set of event assignments,
keyed by organization_id, user_identity_id and event_id. The anchor alone grants
nothing. An event grant without assignments has no authority, never organization
fallback. Each assignment references both the membership and the event through
composite organization-bound foreign keys.

team_invitation gains scope_kind, default organization. team_invitation_event
stores the explicit selection with composite tenant-bound foreign keys. Creation
requires a nonempty, bounded, duplicate-free selection of existing events in the
same organization. Redemption copies the selection into a new membership in the
same transaction as consuming the invitation; deleted/empty selections cannot
redeem as organization grants. Event deletion cascades assignments but does not
change either scope marker. New tables use the existing app.organization_id RLS
policy convention; repositories also bind every lookup to the verified tenant.
Migration is forward-only and does not rewrite old invitations or memberships.

## Central enforcement

The server resolves the membership on every request. RequestContext.eventIds is
absent for organization grants and an explicit set (possibly empty) for restricted
grants. An HTTP boundary installed before *all* admin handlers, module handlers
and extension handlers checks scope independently of per-route permission guards.
Missing resource resolution, unknown resource types, malformed/foreign IDs and
unclassified references fail closed. Direct and indirect resources (entry,
invoice/payment, ticket, campaign, document, artifact and registration group) are
resolved through fixed, tenant-bound queries. References in URL, query and JSON
are checked together; secondary references must belong to the same event.
Request headers, role claims and body fields cannot widen the stored scope.

Organization-wide actions (team, organization data/settings, domain, legal texts,
organization payment configuration and organization templates) are unavailable to
scoped members, even when their canonical role is admin. The team repository also
rechecks organization scope under its existing administration lock. A scoped admin
never counts as the last organization administrator. Existing archived-event and
permission guards still apply after scope admission.

## Lists, switchers and direct links

The event list only returns assigned events; switchers consume that list. Entry
search filters items and totals by the allowed event set, also without a filter. Event-bound lists
(documents, messages and payments) pass the same central boundary; ticket lists
and unread totals filter the allowed event set in SQL. Direct links and denied
organization actions return the identical 404 body, without an existence hint.
New unclassified admin routes are not implicitly available to restricted grants.
The session projection includes eventIds for presentation only; hiding navigation
is not an authorization boundary. UI invitation selection, scope pills, localized
invitation copy and hidden organization settings are delivered in a separate PR
(#444 slice 3). It also hides the form editors that still read the club-wide form
configuration, because a restricted grant cannot reach it.

## Consequences and non-goals

No role redesign, multiple role grants, class responsibility, scoped organization
administration, client-selected authority or arbitrary file/object access. Public
participant portals keep their separate registration-bound authority. Jobs retain
their existing tenant/event ownership; scope admission occurs before staff-created
jobs/effects. Shared person edits retain their existing shared-person refusal and
vehicle copy-on-write rules. Broader tenant RLS rollout is not claimed here: the
new assignment tables have tenant RLS, while HTTP scope admission is mandatory for
staff event access. Scope changes for existing members are not exposed in this
slice; role/status changes retain atomic built-in session revocation.

The repository-wide archive invariant also covers the new event-owned tables.
Existing assignments survive archival and permit role-authorized archived reads;
new assignment inserts/redemption after archival are blocked by the database
archive guard. Unclassified object/assignee references are deliberately denied
until they have an event-bound provenance contract; organization-only storage
ownership is not sufficient for a scoped grant.
