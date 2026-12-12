import type { RequestContext } from './context.js';
import type {
  AdminEntryPassenger,
  AdminEntrySpareVehicle,
  PassengerMode,
} from './passengers.js';

/** One recorded acceptance of a versioned text; `text` is null when the event no longer carries it. */
export interface AdminEntryConsent {
  key: string;
  version: string;
  language: 'de' | 'en';
  acceptedAt: string;
  text: string | null;
  required: boolean | null;
}

export interface AdminEntryHistoryItem {
  id: string;
  kind: 'entry' | 'status' | 'payment' | 'email';
  label: string;
  actor: string;
  occurredAt: string;
  detail: string;
  /** Number of summarised events (security question: wrong answers in the window). */
  count?: number;
  /** Last event of a summarised window; `occurredAt` is its first. */
  endedAt?: string;
}

/** The security question of the registration is locked until the participant redeems the mail code (#321). */
export interface AdminEntryChallengeLock {
  lockedAt: string;
}

export interface AdminEntryDriver {
  /** Display name; edit the structured parts below, never split this string. */
  name: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  country: string | null;
  email: string | null;
  emailVerified: boolean;
  phone?: string | null;
  bloodGroup?: string | null;
  licenseNumber?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  publicationPreference?: 'name_visible' | 'initials' | 'hidden' | null;
  /** Name, birth date and country belong to the person; true when entries elsewhere use the same person. */
  identityShared?: boolean;
  /** Entries of this registration; contact data applies to all of them. */
  registrationEntryCount?: number;
}

export interface AdminEntryVehicle {
  make: string;
  model: string;
  year: number | null;
  registration?: string | null;
  imageUrl?: string | null;
  vehicleType?: string | null;
  displacementCc?: number | null;
  cylinders?: number | null;
  transponderNumber?: string | null;
  vehiclePassNumber?: string | null;
  ownerName?: string | null;
  history?: string | null;
}

export interface AdminEntryInvoice {
  id: string;
  paymentReference: string;
  currency: string;
  totalCents: number;
  paidCents: number;
  paidAt?: string | null;
  status: 'open' | 'partially_paid' | 'paid' | 'cancelled';
  manualPayments?: Array<{ paymentId: string; refundableCents: number }>;
  providerPayments: Array<{
    providerPaymentId: string;
    refundableCents: number;
  }>;
  refundIntent?: {
    status:
      'pending' | 'processing' | 'done' | 'failed' | 'skipped' | 'superseded';
    percent: number | null;
    refundedCents: number;
    failure: string | null;
  } | null;
  /** Reserved refunds the provider could not settle repeatedly; the office resolves them. */
  stuckRefunds?: Array<{
    key: string;
    providerPaymentId: string;
    amountCents: number;
    /** The refund exists at the provider but is not in the ledger yet. */
    providerRefundId?: string | null;
  }>;
}

/** Everything the admin detail shows about one entry beyond the entry record itself. */
export interface AdminEntryDetails {
  driver: AdminEntryDriver;
  vehicle: AdminEntryVehicle;
  invoice?: AdminEntryInvoice | null;
  consents?: AdminEntryConsent[];
  /** Whether this entry's class, under the event's form setting, takes a co-driver. */
  passengerMode?: PassengerMode;
  passenger?: AdminEntryPassenger | null;
  spareVehicle?: AdminEntrySpareVehicle | null;
  /** Set while the participant's security question is hard locked; absent otherwise. */
  challengeLock?: AdminEntryChallengeLock | null;
  eventClass: {
    code: string;
    name: string;
    vehicleType?: 'car' | 'motorcycle' | 'kart' | 'other';
  };
  startNumber: string | null;
  customAnswers: Array<{
    key: string;
    label: string;
    value: string | boolean | null;
    fileDownloadUrl: string | null;
  }>;
}

export interface EntryDriverPatch {
  contactEmail?: string | null;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string | null;
  country?: string | null;
  phone?: string | null;
  bloodGroup?: string | null;
  licenseNumber?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  publicationPreference?: 'name_visible' | 'initials' | 'hidden' | null;
}

export interface EntryVehiclePatch {
  make?: string;
  model?: string;
  year?: number | null;
  registration?: string | null;
  displacementCc?: number | null;
  cylinders?: number | null;
  transponderNumber?: string | null;
  vehiclePassNumber?: string | null;
  ownerName?: string | null;
  history?: string | null;
}

export interface EntryMessage {
  id: string;
  status: 'pending' | 'sending' | 'sent' | 'failed';
  subject: string;
  templateKey: string;
  recipient: string;
  createdAt: string;
  sentAt: string | null;
}

/**
 * - `not_found`: no such entry in the caller's organization.
 * - `person_shared`: the change touches name, birth date or country of a person that other
 *   registrations use; nothing was written.
 */
export type EntryUpdateResult = 'updated' | 'not_found' | 'person_shared';

/**
 * Admin-side maintenance behind one entry.
 * Contact, address, emergency and publication data are stored per registration and apply to
 * the entries of that registration only. A vehicle that several entries share is copied for
 * the edited entry. Every change is audited on each affected entry.
 */
export interface EntryDetailRepository {
  updateDriver(
    ctx: RequestContext,
    entryId: string,
    patch: EntryDriverPatch,
    actor: string,
  ): Promise<EntryUpdateResult>;
  updateVehicle(
    ctx: RequestContext,
    entryId: string,
    patch: EntryVehiclePatch,
    actor: string,
  ): Promise<Exclude<EntryUpdateResult, 'person_shared'>>;
  /**
   * Nennbüro revocation (#291): invalidates every personal mail link, legacy
   * portal link and session of the entry's registration group. True when the
   * entry exists; the revocation itself is recorded in the portal audit trail.
   */
  revokePortalAccess(
    ctx: RequestContext,
    entryId: string,
    actor: string,
  ): Promise<boolean>;
  /** Null when the entry does not exist in the caller's organization. */
  listMessages(
    ctx: RequestContext,
    entryId: string,
  ): Promise<EntryMessage[] | null>;
}
