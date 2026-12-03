# Event onboarding

The production admin shell opens the guided event setup after a successful empty event-index response for an administrator. A failed index response is not an empty installation. Existing drafts remain in the regular administration; the event selector and event settings start a new guided setup explicitly.

The wizard uses the approved onboarding shell, question layout and controls. It asks for actual event dates, classes, prices, capacity and payment configuration, without invented sport categories or account/cloud provisioning. Finishing creates a closed draft through the existing atomic `/admin/events/setup` endpoint and returns to event setup. Publication remains an explicit separate action after terms and configuration have been checked.

## Copy boundary

The selected previous event is an allowlisted configuration template: organizer and arrival notes, participation text, class names/codes/types/prices/capacities and payment methods. New event/class IDs, event names/slugs, dates, registration windows, early-bird deadlines, closed flags and status are not copied. No entries, people, consent acceptances, uploads, invoices or other participant resources are read or copied. Bank details are loaded from the current organization's payment-recipient endpoint, not from participant data. The existing editor makes their organization-wide scope explicit.

## Failure boundary

The event and classes/pricing/terms are created atomically by the existing setup API. Bank-recipient and payment-settings writes are subsequent requests. The wizard retains the created event ID before those requests. Failures are shown and retry continues the same draft; payment data can be corrected without creating another event. If the create response is lost, the client reconciles the unique slug and exact draft identity before continuing. An explicit HTTP rejection is never treated as a successful create. Reload discovers an already-created draft through the event index. Unsaved answers are session memory only; bank details are not persisted to browser storage. There is no new DB migration or API permission surface.

Nennungsablauf is an event-settings section, not permanent main navigation. The command palette's existing shortcut remains a deep link into that section, including after publication.
