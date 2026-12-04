import { z } from 'zod';

/**
 * What a participant may change on their own after submitting: freely, only with
 * the office's approval (change request), or not at all. The organization decides
 * per field; the server enforces it (never the portal).
 */
export const fieldChangeRights = ['free', 'approval', 'locked'] as const;
export type FieldChangeRight = (typeof fieldChangeRights)[number];
export const fieldChangeRightSchema = z.enum(fieldChangeRights);
/** Fields the participant portal can change; the key names the stored value. */
export const changeRightKeys = [
  'firstName',
  'lastName',
  'dateOfBirth',
  'country',
  'phone',
  'street',
  'postalCode',
  'city',
  'emergencyContact',
  'licenseNumber',
  'bloodGroup',
  'make',
  'model',
  'year',
  'displacement',
  'cylinders',
  'transponderNumber',
  'vehiclePassNumber',
  'owner',
  'history',
] as const;
export type ChangeRightKey = (typeof changeRightKeys)[number];
/** Health data: collected only with consent; the participant can always delete it, whatever its change right. */
export const healthFieldKeys = ['bloodGroup', 'emergencyContact'] as const;
const lockedByDefault: readonly string[] = [
  'firstName',
  'lastName',
  'dateOfBirth',
];
const freeByDefault: readonly string[] = [
  'country',
  'phone',
  'street',
  'postalCode',
  'city',
  'emergencyContact',
  'bloodGroup',
];
export const defaultFieldChangeRight = (key: string): FieldChangeRight =>
  lockedByDefault.includes(key)
    ? 'locked'
    : freeByDefault.includes(key)
      ? 'free'
      : 'approval';
export const defaultChangeRights = () =>
  Object.fromEntries(
    changeRightKeys.map((key) => [key, defaultFieldChangeRight(key)]),
  ) as Record<ChangeRightKey, FieldChangeRight>;
export const changeRightsWithDefaults = z
  .preprocess(
    (value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? { ...defaultChangeRights(), ...value }
        : value,
    z.record(z.enum(changeRightKeys), fieldChangeRightSchema),
  )
  .default(defaultChangeRights);
