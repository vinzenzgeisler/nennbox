import { z } from 'zod';

const EventIdSchema = z.string().uuid();
const CountSchema = z.number().int().nonnegative();

/** Filters that the list and the CSV export share. Empty values are never sent. */
export const EntryFilterKeySchema = z.enum([
  'classId',
  'acceptanceStatus',
  'verificationStatus',
  'paymentStatus',
  'search',
]);
export type EntryFilterKey = z.infer<typeof EntryFilterKeySchema>;

export const OverviewWarningSchema = z.object({
  type: z.literal('unverified-email'),
  count: CountSchema,
  filter: z.object({
    eventId: EventIdSchema,
    verificationStatus: z.literal('unverified'),
  }),
});
export type OverviewWarning = z.infer<typeof OverviewWarningSchema>;

export const EVENT_PHASE_KEYS = [
  'preparation',
  'registration-open',
  'registration-closed',
  'event',
  'completion',
  'archived',
] as const;
export const EventPhaseKeySchema = z.enum(EVENT_PHASE_KEYS);
export type EventPhaseKey = z.infer<typeof EventPhaseKeySchema>;

/** Where the event stands and the next date that matters; the server derives it (core `deriveEventPhase`). */
export const EventPhaseSchema = z.object({
  key: EventPhaseKeySchema,
  milestone: z
    .object({
      kind: z.enum([
        'registration-opens',
        'registration-closes',
        'event-starts',
        'event-ends',
        'data-deletion',
      ]),
      on: z.string(),
      days: CountSchema,
    })
    .nullable(),
});
export type EventPhase = z.infer<typeof EventPhaseSchema>;

export const EventOverviewSchema = z.object({
  eventId: EventIdSchema,
  statuses: z.record(z.string(), CountSchema),
  openPayments: z.object({
    count: CountSchema,
    amountCents: CountSchema,
    currency: z.string().min(1),
  }),
  classes: z.array(
    z.object({
      classId: z.string().uuid(),
      name: z.string(),
      occupied: CountSchema,
      capacity: CountSchema.nullable(),
      waitlisted: CountSchema,
      revenueCents: CountSchema,
    }),
  ),
  phase: EventPhaseSchema,
  /** Registrations per local day, oldest first, the last 14 days including today. */
  registrationTrend: z.array(
    z.object({ date: z.string(), count: CountSchema }),
  ),
  money: z.object({
    invoicedCents: CountSchema,
    receivedCents: CountSchema,
    openCents: CountSchema,
    currency: z.string().min(1),
  }),
  /** Entries that hold a place (not withdrawn or rejected) and how many of them have all required documents. */
  documents: z.object({ total: CountSchema, complete: CountSchema }),
  /** "x of y" of the start readiness; `accepted` is the base for everything but `accepted` itself. */
  readiness: z.object({
    holdingPlace: CountSchema,
    accepted: CountSchema,
    paid: CountSchema,
    documentsComplete: CountSchema,
    startNumbered: CountSchema,
    waiverReceived: CountSchema,
    /** Event waiver handling; `off` hides the waiver row. Absent = `advance`. */
    waiverMode: z.enum(['on_site', 'advance', 'off']).optional(),
  }),
  /** Setup checklist while the event is still in preparation; `null` afterwards. */
  setup: z
    .array(
      z.object({
        key: z.enum(['basics', 'classes', 'payments', 'legal']),
        done: z.boolean(),
      }),
    )
    .nullable(),
  /** Open posts are `openPayments`; this adds what only the wrap-up needs. */
  closing: z.object({
    refundsOpenCount: CountSchema,
    participantDeleteOn: z.string().nullable(),
  }),
  daysUntilRegistrationCloses: CountSchema.nullable(),
  warnings: z.array(OverviewWarningSchema),
  missingDocuments: z.object({ count: CountSchema }),
});
export type EventOverview = z.infer<typeof EventOverviewSchema>;

export const EXPORT_FIELDS = [
  'driver',
  'vehicle',
  'class',
  'startNumber',
  'orgaCode',
  'status',
  'price',
] as const;
export const ExportFieldSchema = z.enum(EXPORT_FIELDS);
export type ExportField = z.infer<typeof ExportFieldSchema>;

export const EXPORT_DELIMITERS = [';', ','] as const;
export const ExportDelimiterSchema = z.enum(EXPORT_DELIMITERS);
export type ExportDelimiter = z.infer<typeof ExportDelimiterSchema>;

export const ExportJobStateSchema = z.enum([
  'running',
  'finished',
  'failed',
  'expired',
]);
export type ExportJobState = z.infer<typeof ExportJobStateSchema>;

export const ExportFiltersSchema = z
  .object({
    classId: z.string().uuid().optional(),
    acceptanceStatus: z.string().optional(),
    verificationStatus: z.enum(['unverified', 'verified']).optional(),
    paymentStatus: z.string().optional(),
    search: z.string().optional(),
  })
  .passthrough();
export type ExportFilters = z.infer<typeof ExportFiltersSchema>;

export const ExportJobSchema = z.object({
  jobId: z.string().uuid(),
  status: ExportJobStateSchema,
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  fields: z.array(z.string()),
  delimiter: z.enum([',', ';']).optional(),
  error: z.string().nullable().optional(),
  filters: ExportFiltersSchema,
  downloadUrl: z.string().nullable(),
});
export type ExportJob = z.infer<typeof ExportJobSchema>;
export const ExportJobListSchema = z.array(ExportJobSchema);

export const ExportJobStatusSchema = z.object({
  jobId: z.string().uuid(),
  status: ExportJobStateSchema,
  error: z.string().nullable().optional(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
});
export type ExportJobStatus = z.infer<typeof ExportJobStatusSchema>;

/** A freshly queued artifact job: the CSV route says `running`, the confirmation route `queued`. */
export const ExportQueuedSchema = z.object({
  jobId: z.string().uuid(),
  status: z.enum(['queued', 'running']),
});
export type ExportQueued = z.infer<typeof ExportQueuedSchema>;
