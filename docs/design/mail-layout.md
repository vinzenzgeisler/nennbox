# System mail layout

All tenant outbox templates pass through `renderMailTemplate` and the pure
`packages/worker/src/mail-layout.ts` renderer. Deployment sign-in codes use
the same renderer. No template owns a second document layout. This is shared
Community/Cloud worker composition (ADR 0005), with no environment or tenant
lookup in the presentation functions.

## Design

Reference: Auftrag 3, S1–S6 (E-Mail-Kommunikation). The common document has a
6px club-color strip, compact sender, title and introduction, neutral facts,
optional fixed-tone notice, one primary action and a quiet club footer.
No new notifications, business rules, reminders, unsubscribe behavior or
delivery cadence were adopted from the design proposals.

Presentation uses nested tables, inline critical styles, a 600px fluid document,
Arial/Helvetica fallbacks, explicit foreground/background colors, MSO width
and button padding, mobile gutters and a dark-mode enhancement. Essential
content works without images, style blocks or web fonts.

No new library is needed: the existing templates are small HTML fragments and
a pure string renderer plus the existing accessible brand-color helper covers
the requirements. This avoids a build-time email framework or a second React
rendering stack. Variables are escaped before insertion; titles, branding and
facts are escaped by the layout. Organization template HTML is trusted
administrator-authored content, not participant HTML. Action URLs are limited
to supported protocols. Subjects are normalized to one line.

## Identity and data

Participant mail resolves organization defaults with event branding overrides,
scoped by organization and event IDs. Club logos use tenant-owned storage and
inline CID attachments (PNG/JPEG/WebP, at most 1MiB), not expiring public form
URLs. Missing/unsupported logos leave the readable club name. Team invitations
and deployment sign-in codes always use NENNBOX identity and racing green.

The club footer uses organization name, contact email, event organizer address,
and the explicit organization `imprintUrl`/`privacyUrl` fields (migration 0063).
Missing legal links are omitted rather than guessed from a website. These links
can be managed through the organization API. Plain-text content and actionable
URLs retain their existing copy; HTML-only legacy templates get a text fallback.
No bogus zero payment amount is added to non-payment notification facts.

## Verification

- Structure and text-alternative tests cover every existing template in DE/EN,
  plus the deployment code. Tests cover escaping, links, branding isolation,
  facts, custom content and CID transport.
- Previous exact HTML-fragment expectations in worker mail/status tests now assert
  the escaped fragment inside the intentionally new common HTML document; the
  primary-button label assertion targets its new MSO-compatible inner span.
  Existing plain-text copy expectations are unchanged.
- `system-mail-layout.spec.ts` creates real registration/status/access mail and
  inspects Mailpit's delivered iframe and text at 600px and 390px.
- Run the shared pre-push hook normally and
  `~/Developer/msc/tools/integration-test.sh`.
- Browser regression:
  `~/Developer/msc/tools/isolated-smoke.sh --project=shared-data system-mail-layout.spec.ts --workers=1`.

Chromium/Mailpit checks do not replace native Gmail, Word-renderer Outlook and
Apple Mail certification; compatibility here is based on conservative email
markup. Do not claim those native clients were exercised unless they were.

## Intentional differences from the illustrative reference

Existing subjects and message copy remain intact (including the event in long
headings); the reference's shorter example copy is not a new business template.
Only available facts are shown, never invented start numbers, amounts or due
dates. No unsubscribe, summary cadence, PDF-download or secondary action is
shown without an existing implemented destination. Missing club logos use the
name; missing club legal data leaves those links absent until configured.
The existing organization editor has no new legal-link controls in this change;
these additive fields are available through the organization API.
