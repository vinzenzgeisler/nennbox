# Invitation information (Community 1.0, #444 / slice 1)

Slice 1 introduced organization-wide invitation information without changing
authority. Slice 2 adds the backend event-assignment boundary specified by
[ADR 0007](../adr/0007-event-scoped-membership.md). Canonical roles and permissions
remain unchanged; the persisted grant restricts their resource scope. Slice 3 (UI)
names the assigned events in the invitation mail and on the acceptance page.

## Information and identity

New invitations persist an immutable display-name/email snapshot in nullable
team_invitation.invited_by_label. Resending keeps the original inviter.
Older invitations without a snapshot say “Das Team von <Verein>” /
“The team at <club>”. The expiry is included in localized mail copy.

The anonymous page resolves the bearer token through POST
/public/team-invitations/info, outside the administration bootstrap and shell.

Invalid, unknown, expired, revoked and redeemed links all return the same 404
body. They do not reveal which state exists. The UI shows the shared UI-library
error surface and never mounts authentication or consent for unavailable links.
Opening an active link neither redeems it nor creates a membership. The existing
verified-email match and explicit-consent redemption flow remains authoritative.

The information response allowlists only organization name, canonical role,
inviter snapshot, decorative logo and, for an event-scoped invitation, the display
names of its assigned events (nothing else about them; empty for a whole-club
invitation). No recipient address, IDs, participant data, permissions, legal contact data or internal organization
configuration is returned. The role explanation is local translated copy, not
an authorization decision.

The organization branding reader supplies the name and configured light logo.
Raster logos are read with the resolved tenant ID and only if referenced by the
organization configuration; the response carries image data, not a general
object-storage URL. SVG and images larger than 1 MiB are not served here. Missing
or unavailable logos do not stop the flow. Runtime deployment logos remain a
fallback, as in runtime bootstrap. Invitation mail uses the existing neutral
layout and optional tenant-owned inline logo, not event branding or internal
contact details. Mail language follows the organization locale (de/en).

## Operations and verification

Migration 0095 adds only nullable invited_by_label; it does not rewrite existing
invitations or change memberships, token validation or authorization.

The existing shared public HTTP admission limiter charges the resolved
organization + trusted client before token parsing/lookup (30 requests/minute).
Unavailable limiter/client resolution fails closed; throttles carry Retry-After.
Request bodies are capped at 1 KiB. Responses are private/no-store. Tokens stay
out of URL paths/query strings, referrers and application logs: the browser
removes the original fragment and sends the token only in a POST body.

Coverage: invitation-info API tests, team adapter integration lifecycle tests,
invitation mail tests for every canonical role in both languages, UI consent and
error/locale tests, and a real Mailpit-to-anonymous-page Playwright scenario.
