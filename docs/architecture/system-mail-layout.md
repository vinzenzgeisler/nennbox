# Shared system mail presentation

## Current fact

All existing system-mail types use one pure renderer in
`packages/worker/src/mail-layout.ts`, shared by Community and Cloud (ADR 0005).
`renderMailTemplate` expands the allowlisted placeholders and escapes HTML
variables before applying the layout. Deployment sign-in codes call the same
renderer directly. Team invitations and sign-in codes use NENNBOX branding;
participant mail uses organization defaults with event branding overrides.
Messages and payment reminders use the `message-campaign` template path, not
an independent HTML document. Administrator-authored HTML overrides remain
inside the common content area; they do not replace the outer layout.

The outbox adapter loads organization/contact/legal data and event facts under
the current tenant. The worker resolves a tenant-owned logo through object
storage and attaches it inline by CID. Missing, unsupported or unavailable
logos do not block delivery. No new delivery timing or notification rules are
introduced by presentation.

## Layout contract

The document contains a club-color header, readable sender/name fallback,
message content, available facts, a table-based Outlook-compatible primary
button when the template has an action, and a shared footer. Inline essential
styles, explicit foreground/background colors, dark-mode enhancements and
fluid 600px tables support conservative mail clients. Dynamic subjects are
single-line; every delivery includes plain text, with a fallback for legacy
HTML-only templates. Existing text copies remain unchanged.

Organization `imprintUrl` and `privacyUrl` are additive optional API fields
(migration 0065). Only configured legal links are displayed; destinations
are never inferred from a website. Organization contact and event organizer
address populate the club footer. The current organization editor does not
yet expose those legal-link fields. Deployment/team mail does not inherit
club legal/contact data.

See [design and verification notes](../design/mail-layout.md) for the visual
reference, intentional differences, coverage and browser commands. Native
Gmail, Apple Mail and Word-renderer Outlook certification is not implied by
Chromium/Mailpit or structural MSO tests.
