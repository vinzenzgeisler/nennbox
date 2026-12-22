# Ticket HTTP boundaries

The shared product composition constructs `createPostgresTicketRepository(db)`
and supplies it to the API. Staff ticket routes do not depend on mail delivery;
portal routes require the existing driver portal and registration rate limiter.

## Staff

`ticket:read` and `ticket:write` are explicit grants for administrators and office
staff, not baseline grants for viewers, cashiers or scrutineers. All staff paths
resolve membership and its organization on every request. JSON bodies and list
filters reject unknown fields, including organization spoofing.

- `GET /admin/tickets` returns `{ tickets }`; event, group, entry and status filters.
  Staff queue filters additionally support `search` (literal, case-insensitive subject/email),
  `assignee` (`me`, `unassigned`, or a membership identity UUID), `olderThanDays` (1–365,
  since last update), and `sort` (`updated`, `oldest`, `created`). All are applied before
  the 200-row limit; `me` resolves the authenticated subject on the server.
- `POST /admin/tickets` creates an office-authored conversation.
- `GET /admin/tickets/unread` returns `{ count }`.
- `GET /admin/tickets/:id` returns the conversation, including office-only notes.
- `PATCH /admin/tickets/:id` changes status or assignee.
- `POST /admin/tickets/:id/messages` replies or adds an internal note.
- `GET /admin/ticket-mailbox/parked` lists unattributed and failed inbound mail (`ticket:read`).
- `POST /admin/ticket-mailbox/parked/assign` (`messageId`, `ticketId`) adds the mail text to a ticket as an internal note; `POST .../discard` (`messageId`) clears it (`ticket:write`).

Statuses are `open`, `waiting_participant`, and `resolved`. A public office reply
to an `open` ticket moves it to `waiting_participant`; any participant message
(portal or authenticated mail) reopens it; internal notes never change the status. Repository transactions
apply event archive locks, tenant/reference checks, public projections and read
markers. HTTP validation never replaces database scope constraints.

## Participant portal

`GET/POST /public/driver-portal/tickets`, `GET .../:id`, and `POST .../:id/messages`
use the existing HttpOnly driver-portal cookie. Access always calls ordinary
`driverPortal.session`, never health-erasure access. The tenant comes from public
context resolution; event and registration group come from the live session.
Creation binds participant email from a server-side lookup of that registration group's
contact email, never from request JSON. An optional entry must pass `ownsEntry`.

Participant detail requests carry the registration-group scope and `publicOnly`;
replies force participant author and non-internal visibility. Read and write
budgets run before session/resource lookups, using distinct client/organization
scopes. Mutations use the shared same-origin guard; all responses use private,
no-store caching. Invalid/foreign identifiers return non-disclosing errors.

API authorization and scope tests live in `packages/api/src/tickets.test.ts`;
`tickets-composition.test.ts` exercises production repository wiring without mail.

## Data protection

Ticket text is participant data: it is deleted with the participant data of the
event (retention deletion, deletion of the registration group) and is **not**
removed by the health-data erasure (`erase-group-health`), which only covers the
registration's health fields. Ticket texts are also delivered by email, so the
portal question form asks participants not to send health data through it.
Staff should not copy health data into tickets either.
