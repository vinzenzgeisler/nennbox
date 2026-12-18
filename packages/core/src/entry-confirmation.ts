import type { RequestContext } from './context.js';
import type { PriceSnapshot } from './pricing.js';

export interface EntryConfirmationData {
  readonly language?: import('@nennbox/contracts').ParticipantLocale;
  readonly eventId: string;
  readonly eventName: string;
  readonly eventStartsOn: string;
  readonly registrationGroupId: string;
  readonly driverName: string;
  readonly vehicles: readonly string[];
  readonly classes: readonly string[];
  readonly priceSnapshot: PriceSnapshot;
  /** Currently chargeable group total, excluding deferred fees. */
  readonly collectibleTotalCents: number;
  /** Unpaid invoice balance; zero for cancelled or absent invoices. */
  readonly outstandingCents: number;
  readonly paymentReference: string;
  readonly orgaCodes: readonly string[];
}

export interface EntryConfirmationRepository {
  getByGroup(
    ctx: RequestContext,
    eventId: string,
    registrationGroupId: string,
  ): Promise<EntryConfirmationData | null>;
}
