# Form configuration and participant changes

The settings hub's **Nennformular** editor is the single administration surface
for standard and custom fields, feature options, document types, participation
terms and consents. Organization defaults and event overrides remain in their
existing stores. Moving the editors does not copy or reset configuration.
Existing-event setup never republishes its loaded consent snapshot: opening uses
current server-side terms, including English-only participation terms after the
German version is removed in Nennformular. Setup fields stay disabled while the
saved draft loads or a write is in flight, so delayed loads cannot replace edits.

## Change rights

`RegistrationFormConfig.changeRights` resolves organization defaults followed by
partial event overrides. Identity fields default to `locked`, contact fields to
`free`, vehicle and licence fields to `approval`. These rules are separate from
whether a field is hidden, optional or required. The portal displays the resolved
rights; it cannot grant itself write permissions. Custom answers and uploads are
not currently part of the participant mutation contract.

The shared product composition (ADR 0005) assembles the same repositories and
routes for Community and Cloud. A verified tenant context plus portal token and
entry ownership authorize participant mutations; office reads require
`entry:read`, decisions require `entry:write`. Every query includes the trusted
organization ID. Foreign entry/request IDs return no data or changes.

Free changes use the office data-update path and its audit. Approval changes
store the old and proposed values in `entry_change_request`; they do not change
the entry until accepted. One pending request per organization/entry/field is
allowed; a newer request withdraws its predecessor. Office decisions are locked,
apply through the shared data-update path, and atomically queue the
`change-request-decided` status mail. Decisions appear in the entry history.
The office sees pending requests in the daily overview and entry detail.

## Health data

Blood group and emergency contact are collected only with recorded `health`
consent. Saved drafts also require acceptance of the current event health-consent
version; without it the server strips health values before persistence.
Participants can delete health data independently of field rights,
including after withdrawal. The deletion clears the registration group's values,
redacts their audit values and stored request values, and withdraws pending
health requests for all starts in that registration group. Final withdrawal
reduces existing, unrevoked sessions to erasure-only until their original expiry;
reactivation cannot restore ordinary portal rights to those sessions. Explicitly
revoked or expired credentials cannot erase data. Entry locks use NO KEY UPDATE
in the shared office/change paths so sibling audit foreign-key checks can finish
while erasure holds the group lock, without an entry/group deadlock.

## Migration and evidence

Migration `0067_entry_change_requests` is registered in the Drizzle journal and
snapshot. It maps explicitly configured legacy portal fields to free/locked
rights, journals the configuration change and removes the obsolete field table.
It preserves existing form and consent configuration, adding bilingual optional
health consent text where health fields were already offered.

Two-organization and decision/mail/history evidence lives in
`packages/adapter-postgres/src/entry-change-requests.integration.test.ts`;
legacy-field preservation is checked in `form-config-migration.integration.test.ts`.
The browser flow in `packages/app/e2e/form-configuration.spec.ts` exercises
settings, participant requests and office approval against a real stack.

Automatic event retention uses the same group-health eraser. A completed health
phase seals further health-value writes transactionally, including approval
requests and passenger emergency contacts; consent cannot override an elapsed
retention phase. See [event archives and retention](event-archive-retention.md).

### Distinct participants in the driver portal

The portal validates the driver's visible identity and emergency contact locally.
Passenger conflicts are checked only on submission, including sibling starts under
the group write lock. A refusal returns violation codes, never passenger names.
The UI displays these codes as field errors and clears them when the affected
field changes. Portal views never include passenger data, even after step-up.
