# Ticket mail ingestion

The worker optionally polls one external IMAP mailbox for one explicit tenant.
Community derives the tenant from COMMUNITY_ORGANIZATION_SLUG; Cloud requires
TICKET_IMAP_ORGANIZATION_ID. Mail headers can never select the tenant. SMTP and
the existing organization mail sender configuration remain independent.

A reply address is `t+<ticket UUID without hyphens>.<96-bit HMAC>@<domain>`.
The HMAC binds version, organization and ticket using TICKET_REPLY_KEY. Local
parts fit the SMTP 64-byte limit. A modified token, foreign tenant, wrong domain,
multiple valid ticket recipients or missing route is parked, not guessed from
the subject. Signed source-outbox addresses use a domain-separated key and
an m+ prefix: an authenticated reply to a sent, tenant-owned registration mail
can create a ticket using its stored event/group scope. Unaddressed mail never
supplies event/group association and remains parked for review.
Attachments, automatic replies, invalid IDs
and HTML-only mail are parked.

Raw MIME is limited to 256 KiB (checked by IMAP metadata before download and
again after download), decoded text to 32 KiB and ticket text to 20,000
characters. No HTML conversion or attachment ingestion occurs. Only explicit
quote markers, conventional attribution lines and the standard '-- ' signature
boundary are stripped. Uncertain prose is kept.

A matching From address alone is not participant authentication. Publication
requires the stored participant address plus one trusted receiving-provider
Authentication-Results header for TICKET_IMAP_AUTHSERV_ID, with DMARC pass and
header.from matching the sender domain. The provider MUST remove forged
Authentication-Results headers claiming its authserv-id on incoming mail.
Multiple matching headers, missing DMARC, forwarded mail losing alignment, or
a mismatching participant sender are parked. A signed reply token is a routing
capability, not permission to impersonate an arbitrary participant.

Persistence uses migration 0076. The tenant/Message-ID primary key is the
idempotency boundary, not the mailbox UID. Claims have five-minute leases and
random UUID fences. Publication, public participant message, reopen, audit and
receipt settle in one transaction. Reclaimed workers cannot publish using stale
tokens. A duplicate is marked Seen only when its receipt is terminal; a busy
claim remains unseen for recovery. No IMAP acknowledgement precedes commit.
IMAP UIDVALIDITY is included in transport IDs used for rejected oversized mail.
Runs process at most 50 unseen messages and do not overlap locally.

Published receipts retain no mail body/sender. Parked mail associated with a
live ticket follows that ticket's cascade on erasure; unroutable/archived input
retains no body. Parked sender/subject/body data is cleared after 30 days by
the polling worker; idempotency receipts remain. There is no raw-MIME store.
Parking has no participant-visible effect and does not send an auto-reply.

## Outbound integration

`enqueueTicketReplyMail(db, organizationId, ticketId, messageId, executor)`
loads the message under the tenant and queues public office messages only,
idempotently, through the existing mail outbox and Graphile mail job. Call it
inside the ticket creation/reply transaction, using the inserted message ID and
that transaction as executor; internal notes and participant messages return
null. Sender and branding still come from the organization's existing outbox
configuration. The `ticket-message` template uses the common escaped mail
layout. With ticket mail configured, the worker adds a signed ticket Reply-To to that template and a domain-separated signed source-outbox Reply-To to other registration-group mail. Replies to a sent registration mail create a new scoped question only after matching the stored/current participant address and trusted authentication. Deployment sign-in and team invitations retain their own reply behavior. Without IMAP configuration the organization's Reply-To applies.

No external IMAP mailbox is provisioned, and no mail server is bundled.
Unit tests cover parsing/routing/DMARC and acknowledgement semantics; PostgreSQL
integration tests cover duplicate claims, fences, tenant isolation, spoof parking
and outbox enqueue. Live provider interoperability requires a configured mailbox.
