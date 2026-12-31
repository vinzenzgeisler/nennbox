# Event participant languages

Part of [#109](https://github.com/vinzenzgeisler/nennbox/issues/109), b1 foundation slice.

## Contract and persistence

The shared contracts package owns `ParticipantLocaleSchema` (DE/EN/CS/PL),
`EventLanguagesSchema` (nonempty, unique list) and `defaultEventLanguages`
(DE/EN). Event create/setup accept an optional `languages` list; unrelated
PATCH requests do not introduce defaults or reset stored configuration.
Legacy event responses project DE/EN when no list is present. Core validates
explicit language lists for non-HTTP callers as well.

Migration `0097_event_languages` adds `event.languages` with a DE/EN default
and a DB constraint rejecting unknown, duplicate, NULL and multidimensional
lists. Existing rows acquire DE/EN, without changing original event, class or
consent text. Both ordinary creation and atomic setup use the same columns;
repository mapping returns the stored list, and tenant-scoped updates retain
the existing access and archive guards.

## Organizer-authored content

Optional translations are stored independently from original strings:
`event.translations` maps name, arrival notes and paddock notes to locale
records; `event_class.translations` holds class-name records. Every supplied
locale has an explicit status: `missing` has no text; `source`, `draft`,
`reviewed` and `machine-review-pending` require nonempty text. Absence of
metadata does not claim that a legacy original was translated or reviewed.
A translation metadata update replaces the supplied metadata object; callers
must merge intentionally when editing a single locale. No runtime automatically
translates content or substitutes system-message fallback into authored text.
These records are not a legal-consent publication mechanism. Event/class
translation metadata is admin-only: public event and registration-form
projections exclude it until an explicit publication/readiness flow exists.

## Remaining b1 work / release boundary

This slice deliberately does not enable CS/PL in the registration UI or change
existing DE/EN event behavior. The vocabulary and stored configuration are not
proof of participant-flow readiness; the draft is not full end-to-end b1.

The next slice must:

- add the Event-Setup/onboarding choice with DE/EN selectable and CS/PL visible
  as in preparation; preserve settings on load/copy/save;
- widen registration request/draft/response, group and passenger locale paths,
  including the passenger DB check, and enforce the offered list at public
  writes (including drafts/resume/passenger) and in available form choices;
- persist legal authors' actual language and translation status, never relabel
  one language as another, require exact-language required consents and define
  language-aware readiness without changing existing DE/EN event behavior;
- pass the stored ParticipantLocale through every participant mail/outbox and
  PDF port; system/team communication remains administrative DE/EN;
- keep CS/PL unavailable to participants until b2–d2 are complete.

In particular, the pre-existing organization-legal-text projection currently
labels a single adopted text as DE and EN. That known defect is not repaired by
adding event/class translation metadata; the legal-language slice must remove
that projection, with migration and dedicated consent regression tests.

## Verification

Focused contracts/core/API specs cover legacy defaults, invalid lists,
translation status and HTTP/setup propagation. The PostgreSQL spec executes
the actual new migration against temporary legacy tables, checks untouched
consent/original text, and exercises persisted defaults, explicit lists, class
translations, tenant boundaries and invalid direct DB writes. A historical
pre-0066 fixture seed also remains compatible with its older schema; its class
insert uses stable SQL columns rather than the current ORM-wide projection.
The repository projection assertion remains an exact allowlist with the two
new documented fields; consentTerms stays excluded. No UI/CSS,
preview/service, security, job or module contracts change in this slice.
