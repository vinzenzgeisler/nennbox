import type {
  ChangeRightKey,
  ChangeValue,
  DistinctParticipantViolation,
  EntryChange,
  FieldChangeRight,
} from '@nennbox/contracts';

export type Document = {
  hint?: string | null;
  fileName?: string | null;
  uploadedAt?: string | null;
  validUntil?: string | null;
  key: string;
  name: string;
  required: boolean;
  status: string;
  rejectionReason: string | null;
};
export type Entry = {
  id: string;
  driverName: string;
  className: string;
  status: string;
  statusCategory: string;
  statusLabelDe: string | null;
  waitlistPosition: number | null;
  notes: { id: string; body: string; createdAt: string }[];
  startNumber: string | null;
  vehicle: string;
  vehicleImageUrl?: string | null;
  documents: Document[];
  values?: Partial<Record<ChangeRightKey, ChangeValue>>;
};
export type View = {
  eventName: string;
  /** `off`: the event does not track a waiver, so the waiver card is hidden. */
  waiverMode?: 'on_site' | 'advance' | 'off';
  eventStatus?: string;
  startsOn: string;
  endsOn: string;
  entries: Entry[];
  messages: { subject: string; body: string; sentAt: string | null }[];
  payment: {
    status: string;
    totalCents: number;
    paidCents: number;
    onlinePayable: boolean;
    checkoutPending?: boolean;
    currency: string;
    paymentReference: string;
    accountName: string | null;
    iban: string | null;
    bic: string | null;
  } | null;
  changeRights?: Partial<Record<ChangeRightKey, FieldChangeRight>>;
  healthConsent?: boolean;
  /** Health data stays hidden until a step-up (fresh code or fresh link) unlocks it. */
  healthLocked?: boolean;
  /** Without a step-up the identifying details stay hidden; only their names are listed in `lockedFields`. */
  stepUpLocked?: boolean;
  lockedFields?: ChangeRightKey[];
  /** Which security question unlocks the protected data; `null` when already unlocked. */
  stepUpChallenge?: StepUpChallenge | null;
  changes?: EntryChange[];
};

export type StepUpChallenge = {
  kind: 'postalCode' | 'dateOfBirth' | 'code';
  attemptsLeft: number;
};

export type PortalChanges = Partial<Record<ChangeRightKey, ChangeValue>>;
export type PortalChangeActions = {
  save: (
    entryId: string,
    changes: PortalChanges,
  ) => Promise<boolean | { violations: DistinctParticipantViolation[] }>;
  withdraw: (entryId: string, changeId: string) => Promise<void>;
  deleteHealth: (entryId: string) => Promise<boolean>;
};

export type NoticeTone = 'success' | 'error';

export type PortalBranding = {
  eventSlug: string;
  organizationName?: string;
  organizationLogo?: string | undefined;
};
