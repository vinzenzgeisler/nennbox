import { z } from 'zod';
import { ParticipantLocaleSchema } from './event-languages.js';
import { changeRightKeys } from './registration-change-rights.js';
import { EntryDocumentProjectionSchema } from './documents.js';
import { PassengerModeSchema } from './passenger-mode.js';
import { AdminEntryInvoiceSchema } from './entry-invoice.js';

import { PriceSnapshotSchema } from './entry-price.js';
export { PriceSnapshotSchema } from './entry-price.js';
export const PublicationPreferenceSchema = z.enum([
  'name_visible',
  'initials',
  'hidden',
]);
export const EntryResponse = z
  .object({
    id: z.string().uuid(),
    organizationId: z.string().uuid(),
    orgaCode: z.string().optional(),
    eventId: z.string().uuid(),
    classId: z.string().uuid(),
    registrationGroupId: z.string().uuid(),
    driverPersonId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    waiverReceived: z.boolean().optional(),
    verificationStatus: z.enum(['unverified', 'verified']),
    acceptanceStatus: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
    requestedStartNumber: z.string().nullable(),
    assignedStartNumber: z.string().nullable().optional(),
    startNumberStatus: z
      .enum(['assigned', 'requested', 'unassigned'])
      .optional(),
    waitlistPosition: z.number().int().positive().nullable().optional(),
    waitlistConfirmationDeadline: z
      .string()
      .datetime({ offset: true })
      .nullable()
      .optional(),
    priceSnapshotVersion: z.string().nullable(),
    formSnapshotVersion: z.string().nullable(),
    priceSnapshot: PriceSnapshotSchema.nullable().optional(),
    createdAt: z.string().datetime({ offset: true }),
    revision: z.number().int().min(1).optional(),
    availableActions: z.array(z.string()).optional(),
    acceptanceTransitions: z
      .array(
        z.object({ to: z.string(), label: z.string(), category: z.string() }),
      )
      .optional(),
    deletedAt: z.string().datetime({ offset: true }).nullable(),
    deletionReason: z.string().nullable(),
    adminHistory: z
      .array(
        z
          .object({
            id: z.string(),
            kind: z.enum(['entry', 'status', 'payment', 'email']),
            label: z.string(),
            actor: z.string(),
            occurredAt: z.string().datetime({ offset: true }),
            detail: z.string(),
            count: z.number().int().positive().optional(),
            endedAt: z.string().datetime({ offset: true }).optional(),
          })
          .strict(),
      )
      .optional(),
    pendingChangeSummary: z
      .array(
        z.object({
          fieldKey: z.enum(changeRightKeys),
          requestedAt: z.string().datetime({ offset: true }),
        }),
      )
      .optional(),
    adminDetails: z
      .object({
        driver: z
          .object({
            name: z.string(),
            firstName: z.string(),
            lastName: z.string(),
            dateOfBirth: z.string().nullable(),
            country: z.string().nullable(),
            email: z.string().nullable(),
            emailVerified: z.boolean(),
            phone: z.string().nullable().optional(),
            bloodGroup: z.string().nullable().optional(),
            licenseNumber: z.string().nullable().optional(),
            street: z.string().nullable().optional(),
            postalCode: z.string().nullable().optional(),
            city: z.string().nullable().optional(),
            emergencyContactName: z.string().nullable().optional(),
            emergencyContactPhone: z.string().nullable().optional(),
            publicationPreference:
              PublicationPreferenceSchema.nullable().optional(),
            identityShared: z.boolean().optional(),
            registrationEntryCount: z.number().int().optional(),
          })
          .strict(),
        vehicle: z
          .object({
            make: z.string(),
            model: z.string(),
            year: z.number().int().nullable(),
            imageUrl: z.string().nullable().optional(),
            registration: z.string().nullable().optional(),
            vehicleType: z.string().nullable().optional(),
            displacementCc: z.number().int().nullable().optional(),
            cylinders: z.number().int().nullable().optional(),
            transponderNumber: z.string().nullable().optional(),
            vehiclePassNumber: z.string().nullable().optional(),
            ownerName: z.string().nullable().optional(),
            history: z.string().nullable().optional(),
          })
          .strict(),
        consents: z
          .array(
            z
              .object({
                key: z.string(),
                version: z.string(),
                language: ParticipantLocaleSchema,
                acceptedAt: z.string().datetime({ offset: true }),
                text: z.string().nullable(),
                required: z.boolean().nullable(),
              })
              .strict(),
          )
          .optional(),
        passengerMode: PassengerModeSchema.optional(),
        passenger: z
          .object({
            firstName: z.string(),
            lastName: z.string(),
            email: z.string().nullable(),
            dateOfBirth: z.string().nullable(),
            country: z.string().nullable(),
            phone: z.string().nullable(),
            street: z.string().nullable(),
            postalCode: z.string().nullable(),
            city: z.string().nullable(),
            emergencyContactName: z.string().nullable(),
            emergencyContactPhone: z.string().nullable(),
            source: z.enum(['registration', 'admin']),
            /** recorded: no link yet or expired; invited: a link is open; completed: the co-driver finished. */
            status: z.enum(['recorded', 'invited', 'completed']),
            completedAt: z.string().datetime({ offset: true }).nullable(),
            linkExpiresAt: z.string().datetime({ offset: true }).nullable(),
            consents: z.array(
              z
                .object({
                  key: z.string(),
                  version: z.string(),
                  language: ParticipantLocaleSchema,
                  acceptedAt: z.string().datetime({ offset: true }),
                  text: z.string().nullable(),
                  required: z.boolean().nullable(),
                })
                .strict(),
            ),
          })
          .strict()
          .nullable()
          .optional(),
        spareVehicle: z
          .object({
            make: z.string(),
            model: z.string(),
            year: z.number().int().nullable(),
            registration: z.string().nullable(),
          })
          .strict()
          .nullable()
          .optional(),
        invoice: AdminEntryInvoiceSchema.nullable().optional(),
        challengeLock: z
          .object({ lockedAt: z.string().datetime({ offset: true }) })
          .strict()
          .nullable()
          .optional(),
        eventClass: z
          .object({
            code: z.string(),
            name: z.string(),
            vehicleType: z
              .enum(['car', 'motorcycle', 'kart', 'other'])
              .optional(),
          })
          .strict(),
        startNumber: z.string().nullable(),
        customAnswers: z.array(
          z
            .object({
              key: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/),
              label: z.string(),
              value: z.union([z.string(), z.boolean()]).nullable(),
              fileDownloadUrl: z.string().nullable(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
    documentProjection: EntryDocumentProjectionSchema.optional(),
    statusProjection: z
      .object({
        dimensions: z.array(
          z
            .object({
              key: z.enum([
                'entry',
                'payment',
                'technical_inspection',
                'waiver',
                'email_verification',
              ]),
              value: z.string().min(1),
              label: z.object({ de: z.string(), en: z.string() }).strict(),
              meaning: z.enum([
                'new',
                'in_progress',
                'missing',
                'done',
                'rejected',
                'not_relevant',
              ]),
              required: z.boolean(),
              /** Waiver collected on site and not yet due: neither missing nor counted. */
              deferred: z.boolean().optional(),
              nextAction: z
                .object({
                  key: z.string().min(1),
                  label: z.object({ de: z.string(), en: z.string() }).strict(),
                })
                .strict()
                .nullable(),
            })
            .strict(),
        ),
        documents: z
          .object({
            complete: z.number().int().nonnegative(),
            total: z.number().int().nonnegative(),
          })
          .strict(),
        hints: z.array(
          z
            .object({
              key: z.enum(['double_starter', 'passenger', 'late_entry']),
              present: z.boolean(),
              relatedEntries: z
                .array(
                  z
                    .object({
                      entryId: z.string().uuid(),
                      startNumber: z.string().nullable(),
                    })
                    .strict(),
                )
                .optional(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
  })
  .strict();
export {
  EntryStatusMeaningSchema,
  EntryStatusDimensionConfigSchema,
} from './entry-status-config.js';
export type {
  EntryWorkflowCategory,
  EntryStatusDimensionConfig,
} from './entry-status-config.js';
export const AdminEntryListResponse = z
  .object({
    items: z.array(EntryResponse),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive().max(100),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();
export type EntryResponse = z.infer<typeof EntryResponse>;
export type AdminEntryListResponse = z.infer<typeof AdminEntryListResponse>;
