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
characters. No HTML conversion or attachment ingestion occurs.

### Normalization before persistence

Everything read from a mail is normalized in `normalizeInboundMail` and again
at the repository boundary, after MIME and encoded-word decoding: NUL and all
other C0 control characters (and DEL) are removed from bodies, except tab and
newline; header-derived values (subject, Message-ID, display data) are
single-line, CR/LF become spaces, and lengths are bounded (Message-ID 250,
subject 200, addresses 254, 30 recipients). Addresses containing control
characters are refused. The same subject sanitizing applies to ticket subjects
created in the app, so outbound mail headers never carry line breaks.

### Quote stripping

Only what is provably a quoted original is removed: a trailing quote block that
follows an attribution line (`On … wrote:`, `Am … schrieb …:`, also wrapped over
two lines), an Outlook-style `-----Original Message-----`/`Von:/Gesendet:/Betreff:`
block, a final quote block, and the standard `-- ` signature tail. Bottom-posted
and inline answers (text after or between `>` lines) are kept completely,
including their quotes. If stripping would leave nothing, the full sanitized
text is kept.

### Failure isolation

`ingestTicketMailbox` isolates every mail. A mail that cannot be processed
(invalid or refused mail, or an unexpected error) gets a tenant-scoped receipt
with status `failed`, a short reason code and only sanitized, bounded
sender/subject, is marked Seen and the poll continues with the next mail. If
even the receipt cannot be written (e.g. database outage) the mail stays unseen
and is retried; it never blocks the mails behind it. Mail that is readable but
cannot be attributed (unverified or mismatching sender, `m+` route without
trusted authentication, ambiguous or missing route) is parked **always with its
sanitized, bounded content**. Failed and parked mail appear in the office's
"Nicht zugeordnete E-Mails" view (count, sender, subject, reason, text), where
staff can assign the text to a ticket as an internal note (never visible to the
participant) or discard it. Nothing disappears silently.

A matching From address alone is not participant authentication. Publication
requires the stored participant address plus one trusted receiving-provider
Authentication-Results header for TICKET_IMAP_AUTHSERV_ID, with DMARC pass and
header.from matching the sender domain. TICKET_IMAP_AUTHSERV_ID is required when
IMAP is enabled and must equal the authserv-id the receiving server writes. The
header is parsed per RFC 8601 (comments, quoted strings, version): only that
header's own `dmarc=` resinfo counts, so values echoed inside quoted strings
(for example an attacker-controlled `smtp.mailfrom`) cannot forge a result.
Headers of other authserv-ids are ignored. If more than one header claims the
configured id, or one that mentions it cannot be parsed, nothing is trusted. The
provider MUST remove forged Authentication-Results headers claiming its
authserv-id on incoming mail. Multiple matching headers, missing DMARC,
forwarded mail losing alignment, duplicate `From:` headers, or a mismatching
participant sender are parked or refused. A signed reply token is a routing
capability, not permission to impersonate an arbitrary participant.

Persistence uses migrations 0076 and 0077 (failed/discarded receipt states). The tenant/Message-ID primary key is the
idempotency boundary, not the mailbox UID. Claims have five-minute leases and
random UUID fences. Publication, public participant message, reopen, audit and
receipt settle in one transaction. Reclaimed workers cannot publish using stale
tokens. A duplicate is marked Seen only when its receipt is terminal; a busy
claim remains unseen for recovery. No IMAP acknowledgement precedes commit.
IMAP UIDVALIDITY is included in transport IDs used for rejected oversized mail.
Runs process at most 50 unseen messages and do not overlap locally.

Published receipts retain no mail body/sender. Receipts of every status
(including parked/failed content) are deleted entirely 30 days after creation
by the polling worker, so attacker-chosen Message-IDs cannot accumulate. Parked
mail associated with a live ticket also follows that ticket's cascade on
erasure. There is no raw-MIME store. Parking has no participant-visible effect
and does not send an auto-reply.

## Outbound integration

`enqueueTicketReplyMail(db, organizationId, ticketId, messageId, executor)`
loads the message under the tenant and queues public office messages only,
idempotently, through the existing mail outbox and Graphile mail job. Call it
inside the ticket creation/reply transaction, using the inserted message ID and
that transaction as executor; internal notes and participant messages return
null. Sender and branding still come from the organization's existing outbox
configuration. The `ticket-message` template uses the common escaped mail
layout. With ticket mail configured, the worker adds a signed ticket Reply-To to that template and a domain-separated signed source-outbox Reply-To to other registration-group mail. Replies to a sent registration mail create a new scoped question only after matching the stored/current participant address and trusted authentication. Deployment sign-in and team invitations retain their own reply behavior. Without IMAP configuration the organization's Reply-To applies.

Until a Cloud webhook adapter exists the worker polls exactly one tenant, so signed reply addresses are added only for the organization served by the configured mailbox (TICKET_IMAP_ORGANIZATION_ID, or the community organization). Mail of every other tenant keeps its normal organization Reply-To; replies are never directed at a mailbox that would not route them. Note that for the mailbox tenant the signed `m+` address replaces the organization Reply-To on all registration-group mail.

No external IMAP mailbox is provisioned, and no mail server is bundled.
Unit tests cover parsing/routing/DMARC and acknowledgement semantics; PostgreSQL
integration tests cover duplicate claims, fences, tenant isolation, spoof parking
and outbox enqueue. Live provider interoperability requires a configured mailbox.
