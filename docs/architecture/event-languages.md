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

## Setup language selection (next bounded b1 slice)

Event setup and live event creation now expose “Angebotene Sprachen”: DE/EN
selectable, CS/PL visible but disabled as “in Vorbereitung”, at least one selectable
language retained, and DE+EN as the new/legacy draft default. This is participant
configuration, not the administrative interface language. The field explains that
organizer content and participation terms must exist in each offered language.

The setup client parses the central language contract, keeps the stored list when
loading and copying a template, and sends explicit selections through the existing
atomic setup route or event POST/PATCH. Omitted values on unrelated legacy writes
remain omitted, rather than resetting persisted configuration. Existing prepared
CS/PL values survive round trips without enabling their checkboxes or public form.
Template copies own their language arrays and still exclude participant data,
identifiers, dates, closures and bank details. No new persistence or migration is
needed for this UI-only slice; migration 0097 remains the storage contract.

**This is configuration UI, not completed participant-language enforcement.**
Until the following slices land, saving one offered language does not prove that
public writes/form choices, legal readiness, mail or PDF paths enforce that list.
This Draft must not be presented as complete b1 or as a release-ready single-language
event implementation. CS/PL remain unavailable to participants until b2–d2.

## Remaining b1 work / release boundary

This slice deliberately does not enable CS/PL in the registration UI or change
existing DE/EN event behavior. The vocabulary and stored configuration are not
proof of participant-flow readiness; the draft is not full end-to-end b1.

## Public registration enforcement slice

New submissions and saved drafts reject a language not present in the event's
stored offered list, inside the event-locked transaction and before participant,
submission, draft or outbox writes. Draft resumption checks the current offered
list before consuming the one-time token or rotating upload tokens; a removed
language is not relabeled, and the token remains usable if that language is
restored. HTTP answers use `language_not_offered` (400). Other draft/resume
failures keep their existing neutral, non-enumerating answers.

Completed submission replays still return the stored response even after the
language configuration changes: this is not a new registration write. Legacy
DE/EN defaults and existing consent matching remain unchanged. CS/PL are not
enabled in the public request schemas or UI by this slice. The shared policy is
exported from Core as `assertRegistrationLanguage`; its public-export snapshot is
updated intentionally. No migration, CSS, preview or service changes are needed.

**This is only the registration/draft server boundary, not completed b1.** The
form selector is constrained by the subsequent form-choice slice below.
Passenger and portal paths, ParticipantLocale propagation,
legal-language/readiness repair and mail/PDF ports remain unimplemented here.
The known organization-legal-text defect described below also remains open.

## Offered registration-form choices slice

Public and protected preview form projections now include the stored event language
list. The form validates that list, preserves DE/EN for legacy payloads without it,
and only offers the intersection with the currently usable DE/EN form languages.
A fresh form starts in the requested language when offered, otherwise in the first
offered usable language. Switching retains entered data. Prepared CS/PL values do
not create buttons; a CS/PL-only event has no usable form and stays unavailable.
A resumed draft whose language disappears between resume and form loading is not
silently relabeled. Existing exact-language consent selection is unchanged.

This bounded slice deliberately completes only the form-choice item. The wider
b1 remainder exceeds the prescribed slice budget and remains separate; no claim
of legal readiness, complete b1 or CS/PL release readiness is made. No migration,
mail/PDF contract, authored legal content or CSS changes are included. Visual
acceptance of the 390 px selector remains with the lead.

## Prepared passenger locale slice

Passenger completion/link contracts and recorded driver/passenger consent responses
now use the central ParticipantLocale vocabulary. Migration `0099_passenger_locales`
widens the passenger, nullable registration-group and mail-outbox locale checks,
preserving legacy rows, NULL groups and the passenger DE default.
The schema snapshot follows the previous available snapshot (0097; the manual 0098
migration has no snapshot). The journal retains 0098 unchanged. Office-created
passengers inherit the registration group's stored language, not the administrative
organization language; the existing DE/EN organization default remains only for
legacy groups without a language. Unknown recorded evidence is rejected, never
relabeled German. Exact consent matching and evidence retain the text's actual
language.

Passenger link resolution is unavailable when its stored language is no longer
offered. Completion rechecks the requested language under the existing event lock,
before evidence, passenger updates or token consumption; restoring an offered
language keeps the original unconsumed link usable. Prepared CS/PL passenger views
remain unavailable in the app rather than rendering German terms or controls.
This does not enable CS/PL registration or repair missing legal-language readiness.
The mail enqueue input accepts ParticipantLocale so issuing a prepared passenger
link does not narrow its stored locale; worker/renderer/other mail and PDF paths
remain a separate incomplete slice. Core exports the strict `parseParticipantLocale`
parser (intentional public-export snapshot update); adapters do not bypass the
Core-only runtime dependency boundary. No CSS change.

This branch started on #502 (`feat/109-b1-form-readiness`), because that Draft was
not yet on origin/main. The passenger slice is deliberately bounded by the assigned
window budget: it is not the complete b1 remainder. In particular, registration
request/draft schemas still accepted DE/EN only at that point (widened by the
propagation slice below). No UI readiness hint is claimed.

## Prepared registration locale propagation slice (Draft #512)

Registration request and saved-draft contracts now use ParticipantLocale, as do
adapter submission/draft inputs and typed resume responses. New submission
responses carry the submitted language; the response contract keeps that field
optional solely for unchanged replay of previously stored responses. Groups and
registration-created passengers retain that same language. Draft resumption
strictly parses the stored language before consuming its token. Consent evidence
uses the matched text's actual language, not a separately supplied context locale.
Draft and verification enqueue paths retain ParticipantLocale in the existing
outbox; this is not complete mail-renderer or PDF-port propagation.

CS/PL remain unavailable in the form. A prepared CS/PL draft is never relabeled
English to resume in the current DE/EN interface. Four-locale contract, HTTP and
PostgreSQL regressions cover request parsing, offered-list rejection, draft
removal/restoration, exact-language consent matching/evidence, group/passenger
persistence, outbox locales and stored response replay. Existing DE/EN form
regressions remain unchanged; no visible UI, CSS or public export is added.
Migration `0100_registration_locales` widens the historical draft and consent-
evidence language checks to DE/EN/CS/PL without changing existing rows. The ORM
and new snapshot now describe those checks too; journal 0099 stays unchanged.
A dedicated migration test applies the actual SQL to legacy DE/EN tables and
checks untouched original values, CS/PL acceptance and rejection of unknown/NULL
languages. Migration 0099 already widened group/passenger/outbox constraints.

The full remainder exceeds the prescribed bounded-slice budget. This slice is
**not b1 completion or legal-readiness repair**. In particular it does not fix
the organization-legal-text defect below or add a setup readiness hint.

At #512, the remaining work was (current status and boundary below):

- complete offered-list enforcement and ParticipantLocale propagation at remaining
  portal writes (form choices and passenger completion are already constrained);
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

## Language-aware readiness and setup hint (b1 follow-up)

Opening an event now checks the stored offered list (new-event default DE/EN).
Each offered language needs nonempty participation terms and every event consent
key required in any language. Optional consent keys do not create a translation
requirement. A different language never satisfies a missing text. Complete DE/EN
and single-language DE/EN events remain usable. Migration 0101 narrows existing
offered lists to languages with participation and all required event legal texts;
if none qualify, it keeps DE as fallback (without inventing a text). Complete
bilingual lists and list order remain unchanged; only the DE fallback can add a language.
Only event.languages changes: texts, lifecycle state, participant registrations,
drafts and consent evidence remain byte-for-byte unchanged. New events still
default to DE/EN and cannot open until both authored sets exist. The backfill runs
once, not on subsequent starts or new-event creation.

The setup language field names the languages still missing an event legal text,
with a direct settings-field link to participation terms and consents. New drafts
identify the initial text as German and explain that further versions are edited
after saving. This is a snapshot hint; the server rechecks current persisted texts
when opening and never overwrites texts edited elsewhere.

**Separate remaining legal-author-language slice, not a b1 blocker:** adopted organization legal texts
still have neither author locale nor translation status in storage; their existing
DE/EN double projection is not evidence of two authored versions. Repair is not a
small projection cleanup: it needs a nullable/unknown legacy author locale (never
guessed from organization UI language), locale/version-specific adoption and editor
contracts, a separate migration, and coordinated public legal, memory, consent and
print consumers. This follow-up does not alter that projection or count it as
event-authored readiness. A full organization-wide legal-language readiness claim
is therefore explicitly withheld. No author text is automatically translated.

b1 now provides offered-list enforcement, prepared four-locale submission/draft/
passenger data paths, and exact-language event legal readiness with a setup hint.
The overview setup checklist uses the same event legal check. Its existing
organization-adoption presence check remains, but cannot certify author languages.
The admin consent route, editor and setup loader retain ParticipantLocale too;
organizers can explicitly author prepared CS/PL legal versions without enabling
CS/PL form controls. Saving a DE/EN edit never drops another locale's legal text.
Portal link requests, resends, step-up requests and email-address changes accept
and pass ParticipantLocale unchanged to the existing outbox. The address-change
confirmation strictly parses the stored request locale; it no longer relabels
CS/PL (or unknown data) as German. DE/EN request defaults and all authorization,
rate-limit, token and revocation behavior stay unchanged. These are data-port
preparations, not a claim that the current DE/EN portal UI or mail renderers support
CS/PL. No migration is needed for these existing unconstrained locale fields.

b2 starts with actual CS/PL form/system texts and their UI regression matrix;
it must not silently enable CS/PL before the separate legal-language and release
gates are resolved. Participant mails and PDFs remain after #509 (d1/d2), not this
slice. Administrative communication remains DE/EN.

## Verification

The readiness follow-up adds four-locale Core, HTTP and PostgreSQL regressions
for exact participation and required-key matching, no cross-language fallback,
unchanged full DE/EN terms, stored offered lists, blocked transitions without
lifecycle writes and agreement with the overview checklist. Portal HTTP/DB tests
cover all four locales through request, resend, step-up and both address-change
mails; unknown stored request locales roll back without German fallback. The
setup hint tests cover missing languages, optional keys, legacy/single-language
DE/EN and the direct editor target. One focused setup browser spec checks that
target on the real stack and prepares only a 390 px image for lead acceptance.
No new CSS, exports or services are introduced. Data-only migration 0101 preserves
the unchanged DE/EN schema default; the journal records this one-time backfill.

Local verification for Draft #514: 60 focused unit/UI/HTTP tests, 10 PostgreSQL
tests through the integration helper (only the changed specs selected), build and
the regular pre-push gates pass. The one targeted Playwright spec passes on the
isolated stack, including the 390 px field-overflow check and real editor focus.
Its fixture explicitly removes inherited template terms rather than assuming they
are absent. A shorter action label avoids mobile overflow without new CSS. Final
390 px image acceptance remains with the lead; no full browser-suite run is claimed.

The prepared passenger slice adds a four-locale contract/consent/projection matrix,
focused app regressions proving DE/EN remain usable and CS/PL stay unavailable,
and PostgreSQL coverage for the actual additive legacy migration, inherited
driver language, removed/restored languages, unused tokens after rejection, exact
consent language and unknown direct DB writes. It adds no readiness UI and makes
no browser/visual-acceptance claim.

The form-choice slice adds targeted UI regression tests for DE-only, EN-only,
legacy DE/EN, retained input, prepared CS/PL, unavailable CS/PL-only events,
draft-language removal and fresh memory imports. PostgreSQL assertions cover
stored offered languages in public and protected preview form projections. A
focused browser spec exercises the real projection through an isolated event's
protected preview with its own invited administrator; it does not claim public
submission or legal-readiness coverage. No public exports change in this slice.

The registration/draft enforcement slice adds a four-locale guard matrix and
HTTP error/neutral-response tests. Targeted PostgreSQL specs verify side-effect-free
rejection, DE-only/EN-only submissions, unchanged mixed outcomes and stored replay,
plus draft-language rejection, unconsumed resume tokens and successful DE/EN resumes.
No UI changes are included, so this slice adds no browser or visual acceptance claim.

Setup UI specs cover DE+EN defaults, DE-only/EN-only selection, the last selectable
language guard, prepared locales, independent reset defaults, template copies,
loading and explicit atomic/ordinary create/PATCH requests. A focused browser spec
uses a uniquely invited administrator and a new event to exercise creation, reload,
editing and copying through the real stack. No app CSS or public package exports
are added; visual acceptance remains with the lead.

For the merged foundation, focused contracts/core/API specs cover legacy defaults, invalid lists,
translation status and HTTP/setup propagation. The PostgreSQL spec executes
the actual new migration against temporary legacy tables, checks untouched
consent/original text, and exercises persisted defaults, explicit lists, class
translations, tenant boundaries and invalid direct DB writes. A historical
pre-0066 fixture seed also remains compatible with its older schema; its class
insert uses stable SQL columns rather than the current ORM-wide projection.
The repository projection assertion remains an exact allowlist with the two
new documented fields; consentTerms stays excluded. The foundation changed no UI/CSS.
The subsequent setup UI slice adds no CSS and changes no preview/service, security,
job or module contracts.
