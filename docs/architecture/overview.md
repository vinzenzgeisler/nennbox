# Overview (Übersicht)

The overview answers three questions in a fixed order: **where do we stand** (phase bar),
**what is to do today** (one task list), **how is it running** (figures of the phase, class
occupancy). It replaces the six equal blocks of #194/#233/#237 and changes presentation and
ranking only. Task logic stays in the [workbasket engine](workbasket-engine.md).

## Phase

`deriveEventPhase` (core, pure) maps the lifecycle status of #249 and the dates to one of
`preparation`, `registration-open`, `registration-closed`, `event`, `completion`, `archived`
plus the next milestone with its calendar-day distance in the organization's time zone.

| Status | Rule |
| --- | --- |
| `draft` | preparation; next: registration opens, else event start |
| `open` | before the opening time: preparation; closing time passed: as `closed`; otherwise registration-open, next: registration closes |
| `closed` | before the start day: registration-closed; start to end day: event; afterwards: completion |
| `completed` | completion; next: deletion date of the participant data (#280) |
| `archived` | archived |

## Data

`GET /admin/events/:id/overview` (`entry:read`) is built by `createOverviewRepository`. Besides
the former status counts, classes, open payments and missing documents it returns the phase, the
registration trend (14 local days), money (shares the invoice-total query of the payment area,
#285), document completeness, start readiness, the open-refund count, the deletion date and, only
in preparation, a setup checklist (event basics, classes with prices, payment methods, required
legal texts).

Start readiness counts entries that hold a place; "x von y" is measured against the admitted
entries, except "Zugelassen", which is measured against all entries holding a place. The waiver
uses the existing waiver dimension (`f_signed`/`bf_signed`).

Class fees are the sum of the price snapshots of the entries that hold a place and are not on the
waitlist; they are not an invoice total.

## Figures by phase

- **Preparation:** setup checklist with progress.
- **Registration open:** entries against capacity (only if every class has a limit), money
  (received, open), documents complete in percent, registration trend.
- **Registration closed / event:** start readiness with a rest list where the entry list can filter
  (payment, documents).
- **Completion / archive:** open posts, open refunds, deletion date, link to close/archive.

Entries without a confirmed e-mail address stay a plain hint (no workbasket rule exists for it).

## Not shown

The concept lists tickets as a task group and "Haftverzicht gedruckt", "Formular" and
"Mail-Absender" as figures. Tickets are not part of the engine (unread count lives in the
navigation), printing is not recorded per entry (the received waiver is shown instead), and there
is no stored signal for form or mail sender completeness.
