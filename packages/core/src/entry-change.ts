import {
  RegistrationFormConfigPatchSchema,
  changeRightKeys,
  defaultFieldChangeRight,
  parseChangeValue,
  type ChangeRightKey,
  type ChangeValue,
  type DistinctParticipantViolation,
  type EntryChange,
  type EntryChangeStatus,
  type FieldChangeRight,
} from '@nennbox/contracts';
import type { RequestContext } from './context.js';
import type { EntryDriverPatch, EntryVehiclePatch } from './entry-detail.js';

export { changeRightKeys };
export type { ChangeRightKey, ChangeValue, FieldChangeRight, EntryChange };

/**
 * What a participant may change per field. The event overrides single fields of the
 * organization's setting; a key neither names (older stored configurations) keeps its default,
 * so no stored configuration stops working.
 */
export function resolveFieldChangeRights(
  organization: unknown,
  event: unknown,
): Record<ChangeRightKey, FieldChangeRight> {
  const parse = (config: unknown) => {
    const result = RegistrationFormConfigPatchSchema.safeParse(config);
    return result.success ? result.data.changeRights : undefined;
  };
  const organizationRights = parse(organization);
  const eventRights = parse(event);
  return Object.fromEntries(
    changeRightKeys.map((key) => [
      key,
      eventRights?.[key] ??
        organizationRights?.[key] ??
        defaultFieldChangeRight(key),
    ]),
  ) as Record<ChangeRightKey, FieldChangeRight>;
}

/** The stored field that a change right key writes: a driver (person or registration) or a vehicle column. */
export function patchForChange(
  key: ChangeRightKey,
  value: ChangeValue,
):
  | { subject: 'driver'; patch: EntryDriverPatch }
  | { subject: 'vehicle'; patch: EntryVehiclePatch } {
  switch (key) {
    case 'emergencyContact': {
      const contact = value as { name: string | null; phone: string | null };
      return {
        subject: 'driver',
        patch: {
          emergencyContactName: contact.name,
          emergencyContactPhone: contact.phone,
        },
      };
    }
    case 'displacement':
      return {
        subject: 'vehicle',
        patch: { displacementCc: value as number | null },
      };
    case 'owner':
      return {
        subject: 'vehicle',
        patch: { ownerName: value as string | null },
      };
    case 'make':
    case 'model':
    case 'year':
    case 'cylinders':
    case 'transponderNumber':
    case 'vehiclePassNumber':
    case 'history':
      return {
        subject: 'vehicle',
        patch: { [key]: value } as EntryVehiclePatch,
      };
    default:
      return { subject: 'driver', patch: { [key]: value } as EntryDriverPatch };
  }
}

/** Values that cannot be empty in storage; they are never cleared, whatever the form setting. */
const alwaysFilled: readonly ChangeRightKey[] = [
  'firstName',
  'lastName',
  'make',
  'model',
];

export type ChangeCheck =
  | { ok: true; value: ChangeValue }
  | { ok: false; reason: 'invalid' | 'hidden' | 'required' };

/** Health data: asked only with consent, and the participant can always delete it. */
export const healthChangeKeys: readonly ChangeRightKey[] = [
  'bloodGroup',
  'emergencyContact',
];

/**
 * Fields only a participant with a fresh step-up (a code mailed to the contact
 * address, or a link younger than 15 minutes, #291) may read, change or clear
 * through the portal: health data and the identifying personal data (birth
 * date, address, phone, licence number). Name, class, status, start number,
 * payment and document state stay visible without a code. The server enforces
 * it per field, before values are compared, so a refused field never answers
 * "unchanged" and never reveals a stored value.
 */
export const identityChangeKeys: readonly ChangeRightKey[] = [
  'dateOfBirth',
  'phone',
  'street',
  'postalCode',
  'city',
  'licenseNumber',
];
export const stepUpChangeKeys: readonly ChangeRightKey[] = [
  ...healthChangeKeys,
  ...identityChangeKeys,
];

/**
 * A field that the form does not ask for (state `hidden`) is not changed here either; a field
 * the form requires cannot be emptied. Empty is `null` after validation.
 */
export function checkChange(
  key: ChangeRightKey,
  raw: unknown,
  stateOf: (key: ChangeRightKey) => 'required' | 'optional' | 'hidden' | null,
): ChangeCheck {
  const state = stateOf(key);
  const parsed = parseChangeValue(key, raw);
  if (!parsed.ok) return { ok: false, reason: 'invalid' };
  const empty =
    parsed.value === null ||
    (typeof parsed.value === 'object' && parsed.value.name === null);
  if (empty && healthChangeKeys.includes(key))
    return { ok: true, value: parsed.value };
  if (state === 'hidden') return { ok: false, reason: 'hidden' };
  if (empty && (state === 'required' || alwaysFilled.includes(key)))
    return { ok: false, reason: 'required' };
  return { ok: true, value: parsed.value };
}

export type ChangeRefusal =
  | 'locked'
  | 'invalid'
  | 'hidden'
  | 'required'
  /** The name, birth date or country belongs to a person other registrations use too. */
  | 'shared'
  /** Health data is stored only with the participant's consent. */
  | 'consent'
  /** The field is sensitive: the session needs a fresh step-up first (#291). */
  | 'step_up';

export interface FieldChangeOutcome {
  /** Changed at once (right: free). */
  applied: ChangeRightKey[];
  /** Waiting for the office (right: approval). */
  requested: ChangeRightKey[];
  /** Same value as stored; nothing to do. */
  unchanged: ChangeRightKey[];
}

export type FieldChangeResult =
  | ({ result: 'ok' } & FieldChangeOutcome)
  /** Nothing was changed: at least one field cannot be changed this way. */
  | {
      result: 'refused';
      violations?: DistinctParticipantViolation[];
      refused: Array<{ key: ChangeRightKey; reason: ChangeRefusal }>;
    }
  | { result: 'not_found' };

/** Office side of change requests. Every call is tenant-scoped through the request context. */
export interface EntryChangeRepository {
  list(
    ctx: RequestContext,
    filter: { eventId?: string; entryId?: string; status?: EntryChangeStatus },
  ): Promise<EntryChange[]>;
  /** Open requests per entry of one event, for lists and badges. */
  pendingCounts(
    ctx: RequestContext,
    eventId: string,
  ): Promise<Array<{ entryId: string; count: number; oldestAt: string }>>;
  decide(
    ctx: RequestContext,
    changeId: string,
    decision: { accept: boolean; reason?: string | undefined },
    actor: string,
  ): Promise<
    | { result: 'decided'; change: EntryChange }
    | {
        result:
          | 'not_found'
          | 'already_decided'
          | 'person_shared'
          | 'stale'
          | 'consent';
      }
  >;
}

/** Stored values of one entry, flat: person, registration contact data and vehicle together. */
export interface ChangeSource {
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  country: string | null;
  phone: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  licenseNumber: string | null;
  bloodGroup: string | null;
  make: string;
  model: string;
  year: number | null;
  displacementCc: number | null;
  cylinders: number | null;
  transponderNumber: string | null;
  vehiclePassNumber: string | null;
  ownerName: string | null;
  history: string | null;
}

export function readChangeValue(
  key: ChangeRightKey,
  source: ChangeSource,
): ChangeValue {
  switch (key) {
    case 'emergencyContact':
      return {
        name: source.emergencyContactName,
        phone: source.emergencyContactPhone,
      };
    case 'displacement':
      return source.displacementCc;
    case 'owner':
      return source.ownerName;
    default:
      return source[key];
  }
}

export function sameChangeValue(a: ChangeValue, b: ChangeValue): boolean {
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object'
  )
    return a.name === b.name && a.phone === b.phone;
  return a === b;
}

export const changeFieldLabels: Record<
  ChangeRightKey,
  { de: string; en: string }
> = {
  firstName: { de: 'Vorname', en: 'First name' },
  lastName: { de: 'Nachname', en: 'Last name' },
  dateOfBirth: { de: 'Geburtsdatum', en: 'Date of birth' },
  country: { de: 'Land', en: 'Country' },
  phone: { de: 'Telefon', en: 'Phone' },
  street: { de: 'Straße', en: 'Street' },
  postalCode: { de: 'Postleitzahl', en: 'Postal code' },
  city: { de: 'Ort', en: 'City' },
  emergencyContact: { de: 'Notfallkontakt', en: 'Emergency contact' },
  licenseNumber: { de: 'Lizenz', en: 'Licence' },
  bloodGroup: { de: 'Blutgruppe', en: 'Blood group' },
  make: { de: 'Marke', en: 'Make' },
  model: { de: 'Modell', en: 'Model' },
  year: { de: 'Baujahr', en: 'Year' },
  displacement: { de: 'Hubraum', en: 'Displacement' },
  cylinders: { de: 'Zylinder', en: 'Cylinders' },
  transponderNumber: { de: 'Transponder', en: 'Transponder' },
  vehiclePassNumber: { de: 'Fahrzeugpass', en: 'Vehicle pass' },
  owner: { de: 'Eigentümer', en: 'Owner' },
  history: { de: 'Fahrzeughistorie', en: 'Vehicle history' },
};

/** Plain-text rendering of a value for mails and the office list; empty reads as a dash. */
export function formatChangeValue(
  key: ChangeRightKey,
  value: ChangeValue | undefined,
): string {
  if (value === null || value === undefined || value === '') return '–';
  if (typeof value === 'object')
    return value.name ? `${value.name}, ${value.phone ?? ''}`.trim() : '–';
  return key === 'displacement' ? `${value} ccm` : String(value);
}
