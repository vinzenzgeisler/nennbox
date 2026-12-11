import type { EntryResponse as Entry } from '@nennbox/contracts';
import { formatMoney } from '../../../format.js';

export const NOT_GIVEN = 'nicht angegeben';

const VEHICLE_TYPES: Record<string, string> = {
  car: 'Auto',
  motorcycle: 'Motorrad',
  kart: 'Kart',
  other: 'Sonstiges',
};
/** The vehicle type follows the class; an unknown stored value is shown as it is, never guessed. */
export const vehicleTypeLabel = (type: string | null | undefined) =>
  type ? (VEHICLE_TYPES[type] ?? type) : null;
type Dimension = NonNullable<Entry['statusProjection']>['dimensions'][number];

const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options });
const full = formatter({
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const short = formatter({
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const dateOnly = formatter({ dateStyle: 'medium' });

export const formatDateTime = (iso: string) =>
  full.format(new Date(iso)).replace(', ', ' ');
export const formatShortDateTime = (iso: string) =>
  short.format(new Date(iso)).replace(', ', ' ');
export { formatMoney };
export const formatBirthDate = (value: string | null | undefined) =>
  value ? dateOnly.format(new Date(`${value}T12:00:00`)) : null;

export function countryName(code: string | null | undefined) {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(['de'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The common starting countries of the club events; any other stored code stays selectable. */
export const COUNTRY_CODES = [
  'DE',
  'AT',
  'CH',
  'CZ',
  'PL',
  'NL',
  'BE',
  'FR',
  'IT',
  'GB',
  'DK',
  'SE',
  'NO',
  'FI',
  'HU',
  'SK',
  'SI',
  'HR',
  'ES',
  'PT',
  'LU',
  'LI',
  'US',
] as const;

export const PUBLICATION_LABELS = {
  name_visible: 'Name sichtbar',
  initials: 'Nur Initialen',
  hidden: 'Nicht veröffentlichen',
} as const;

type Driver = NonNullable<Entry['adminDetails']>['driver'];

/** Empty-string draft defaults for every editable driver field. */
export const driverDraftDefaults = (
  driver: Driver,
): Record<string, string> => ({
  firstName: driver.firstName,
  lastName: driver.lastName,
  dateOfBirth: driver.dateOfBirth ?? '',
  country: driver.country ?? '',
  phone: driver.phone ?? '',
  bloodGroup: driver.bloodGroup ?? '',
  licenseNumber: driver.licenseNumber ?? '',
  street: driver.street ?? '',
  postalCode: driver.postalCode ?? '',
  city: driver.city ?? '',
  emergencyContactName: driver.emergencyContactName ?? '',
  emergencyContactPhone: driver.emergencyContactPhone ?? '',
  publicationPreference: driver.publicationPreference ?? '',
});

export function lastChangeAt(entry: Entry): string | null {
  const times = (entry.adminHistory ?? []).map((item) => item.occurredAt);
  return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null;
}

const DIMENSION_NAMES: Record<Dimension['key'], string> = {
  entry: 'Status',
  payment: 'Zahlung',
  technical_inspection: 'Abnahme',
  waiver: 'Haftverzicht',
  email_verification: 'E-Mail',
};
export const dimensionName = (key: Dimension['key']) => DIMENSION_NAMES[key];

/** "Zahlung · Bezahlt"; a verified e-mail reads as one word pair like in the design. */
export function dimensionLabel(item: Dimension) {
  return `${DIMENSION_NAMES[item.key]} · ${item.label.de}`;
}

const MISSING_NAMES: Record<string, string> = {
  payment: 'die Zahlung',
  technical_inspection: 'die technische Abnahme',
  waiver: 'der Haftverzicht',
};
/** Open requirements that still block a clean acceptance, as one German phrase. */
export function missingRequirements(entry: Entry): string | null {
  const names =
    entry.statusProjection?.dimensions
      .filter(
        (item) =>
          item.key in MISSING_NAMES &&
          item.required &&
          item.meaning !== 'done' &&
          item.meaning !== 'not_relevant',
      )
      .map((item) => MISSING_NAMES[item.key]!) ?? [];
  if (!names.length) return null;
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
    : names[0]!;
}

export { timelineFor, type TimelineItem } from './entryTimeline.js';

/** Whether the server offers this action for the entry. A missing list offers nothing. */
export const entryCan = (entry: Entry, action: string): boolean =>
  entry.availableActions?.includes(action) ?? false;

/** Cancelled groups with pending refunds must not ask for another incoming payment. */
export function canRecordPayment(entry: Entry): boolean {
  const invoice = entry.adminDetails?.invoice;
  const payment = entry.statusProjection?.dimensions.find(
    (d) => d.key === 'payment',
  );
  return (
    ['open', 'partially_paid'].includes(invoice?.status ?? '') &&
    !['refund_pending', 'not_relevant'].includes(payment?.value ?? '')
  );
}
