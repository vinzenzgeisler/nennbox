import type { EventOverview } from '@nennbox/contracts';

/** Complete overview answer for tests; override only what a test is about. */
export function overviewFixture(
  overrides: Partial<EventOverview> = {},
): EventOverview {
  return {
    eventId: 'event',
    statuses: {},
    openPayments: { count: 0, amountCents: 0, currency: 'EUR' },
    classes: [],
    daysUntilRegistrationCloses: null,
    warnings: [],
    missingDocuments: { count: 0 },
    phase: { key: 'registration-open', milestone: null },
    registrationTrend: [],
    money: {
      invoicedCents: 0,
      receivedCents: 0,
      openCents: 0,
      currency: 'EUR',
    },
    documents: { total: 0, complete: 0 },
    readiness: {
      holdingPlace: 0,
      accepted: 0,
      paid: 0,
      documentsComplete: 0,
      startNumbered: 0,
      waiverReceived: 0,
    },
    setup: null,
    closing: { refundsOpenCount: 0, participantDeleteOn: null },
    ...overrides,
  };
}
