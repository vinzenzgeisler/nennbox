# Administration navigation

The shared shell follows the Y2 menu reference. Its registry has two semantic groups: daily work (Übersicht, Nennungen, Zahlungen, Nachrichten, Dokumente) and Einstellungen. Group headings are not shown above the first or bottom group; settings stay at the bottom with the user identity. The selected event remains in the header breadcrumb, never a separate navigation mode.

Dokumente uses the existing exports destination. Payments uses the existing payment-filtered entries view. No event-day mode or placeholder navigation is advertised. Messages and payments require entry:write; settings requires role:admin. Empty groups disappear after permission filtering.

Setup and workflow are settings destinations, not permanent sidebar entries. They remain reachable through settings and command search. Modules are available only with the existing module-management permission. Mobile navigation uses the same filtered registry and its existing mobile flags.

## Workflow editor

The light editor applies W4's selection-and-side-panel interaction to supported status and transition settings. Desktop shows a compact list on the left and the selected item's configuration on the right; narrow screens put configuration immediately after its selected row. Explanations appear where decisions are made; technical keys are under advanced settings. Each list has at most one open editor and retains the shared disclosure's invalid-field handling.

Only implemented status/transition behavior is offered: labels, colors, categories, allowed roles, reason requirements and notifications. The full W4 automation types (conditions, timed waits and scheduled actions) are not represented as working features. Payment, documents and confirmation remain independent dimensions.

All three templates include a reachable waitlist because the server validator requires every workflow category. Their decision paths differ through the optional review status or mandatory waitlist; the template cards describe the waitlist option explicitly. Template tests use the real core validator, not a local imitation. Choosing a template changes only the draft; the activation flow owns migration preview and confirmation.
