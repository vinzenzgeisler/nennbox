import { z } from 'zod';
import {
  changeRightKeys,
  type ChangeRightKey,
} from './registration-change-rights.js';
import { entryDriverFields, entryVehicleFields } from './entry-detail.js';

/**
 * A change a participant asks for after submitting. Free changes apply at once, changes
 * "with approval" wait for the office as a change request. The value shape follows the
 * stored field, validated by the same bounds as the office's own edit.
 */
const emergencyContactValue = z
  .object({
    name: entryDriverFields.shape.emergencyContactName,
    phone: entryDriverFields.shape.emergencyContactPhone,
  })
  .strict()
  .refine((value) => (value.name === null) === (value.phone === null), {
    message: 'Emergency contact needs name and phone together',
  });
export const changeValueSchemas = {
  firstName: entryDriverFields.shape.firstName,
  lastName: entryDriverFields.shape.lastName,
  dateOfBirth: entryDriverFields.shape.dateOfBirth,
  country: entryDriverFields.shape.country,
  phone: entryDriverFields.shape.phone,
  street: entryDriverFields.shape.street,
  postalCode: entryDriverFields.shape.postalCode,
  city: entryDriverFields.shape.city,
  emergencyContact: emergencyContactValue,
  licenseNumber: entryDriverFields.shape.licenseNumber,
  bloodGroup: entryDriverFields.shape.bloodGroup,
  make: entryVehicleFields.shape.make,
  model: entryVehicleFields.shape.model,
  year: entryVehicleFields.shape.year,
  displacement: entryVehicleFields.shape.displacementCc,
  cylinders: entryVehicleFields.shape.cylinders,
  transponderNumber: entryVehicleFields.shape.transponderNumber,
  vehiclePassNumber: entryVehicleFields.shape.vehiclePassNumber,
  owner: entryVehicleFields.shape.ownerName,
  history: entryVehicleFields.shape.history,
} satisfies Record<ChangeRightKey, z.ZodType>;

export type EmergencyContactValue = z.infer<typeof emergencyContactValue>;
export type ChangeValue = string | number | EmergencyContactValue | null;

/** Validates one value; the result is exactly what is stored or kept in the request. */
export function parseChangeValue(
  key: ChangeRightKey,
  raw: unknown,
): { ok: true; value: ChangeValue } | { ok: false } {
  const parsed = changeValueSchemas[key].safeParse(raw);
  return parsed.success
    ? { ok: true, value: parsed.data as ChangeValue }
    : { ok: false };
}

export const EntryChangeSubmitRequest = z
  .object({
    changes: z
      .partialRecord(z.enum(changeRightKeys), z.unknown())
      .refine((value) => Object.keys(value).length > 0),
  })
  .strict();
export const entryChangeStatuses = [
  'pending',
  'accepted',
  'rejected',
  'withdrawn',
] as const;
export const EntryChangeStatusSchema = z.enum(entryChangeStatuses);
export type EntryChangeStatus = z.infer<typeof EntryChangeStatusSchema>;
export const EntryChangeDecisionRequest = z
  .object({
    decision: z.enum(['accept', 'reject']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((value) => value.decision === 'accept' || Boolean(value.reason), {
    message: 'A rejection needs a reason',
  });
export const EntryChangeSchema = z
  .object({
    id: z.string().uuid(),
    entryId: z.string().uuid(),
    eventId: z.string().uuid(),
    fieldKey: z.enum(changeRightKeys),
    oldValue: z.unknown(),
    newValue: z.unknown(),
    status: EntryChangeStatusSchema,
    requestedAt: z.string(),
    decidedAt: z.string().nullable(),
    decidedBy: z.string().nullable(),
    decisionReason: z.string().nullable(),
    /** Set only on the office list: who the entry belongs to. */
    participant: z
      .object({
        name: z.string(),
        startNumber: z.string().nullable(),
        vehicle: z.string(),
      })
      .optional(),
    /** The class the new value would move the entry to is for the office to judge; this flags the likely effect. */
    effect: z.enum(['class']).nullable().optional(),
  })
  .strict();
export type EntryChange = z.infer<typeof EntryChangeSchema>;
