import type { RequestContext } from './context.js';
import type { ParticipantMemoryManagement } from '@nennbox/contracts';

/** Retention bounds in days; the organization chooses a value inside them. */
export interface ParticipantMemoryRetention {
  defaultDays: number;
  minimumDays: number;
  maximumDays: number;
}
export const defaultParticipantMemoryRetention: ParticipantMemoryRetention = {
  defaultDays: 730,
  minimumDays: 365,
  maximumDays: 1095,
};
export function assertParticipantMemoryRetention(
  value: ParticipantMemoryRetention,
): ParticipantMemoryRetention {
  const { minimumDays, defaultDays, maximumDays } = value;
  if (
    ![minimumDays, defaultDays, maximumDays].every(Number.isSafeInteger) ||
    minimumDays < 365 ||
    maximumDays > 1095 ||
    defaultDays < minimumDays ||
    maximumDays < defaultDays
  )
    throw new Error('Invalid participant memory retention bounds');
  return value;
}
/**
 * Deployment configuration may be too small or too large for the statutory
 * bounds (365–1095 days). Instead of refusing to start, every value is clamped
 * into the bounds and each correction is reported (callers log the warnings).
 * Non-integers remain configuration errors.
 */
export function clampParticipantMemoryRetention(
  raw: ParticipantMemoryRetention,
  names: Record<keyof ParticipantMemoryRetention, string> = {
    defaultDays: 'defaultDays',
    minimumDays: 'minimumDays',
    maximumDays: 'maximumDays',
  },
): { bounds: ParticipantMemoryRetention; warnings: string[] } {
  const floor = defaultParticipantMemoryRetention.minimumDays;
  const ceiling = defaultParticipantMemoryRetention.maximumDays;
  const warnings: string[] = [];
  const fit = (
    key: keyof ParticipantMemoryRetention,
    low: number,
    high: number,
  ) => {
    const value = raw[key];
    if (!Number.isSafeInteger(value) || value < 1)
      throw new Error(`${names[key]} must be a positive integer`);
    const fitted = Math.min(Math.max(value, low), high);
    if (fitted !== value)
      warnings.push(
        `${names[key]}=${value} is outside ${low}–${high} days and was set to ${fitted}`,
      );
    return fitted;
  };
  const minimumDays = fit('minimumDays', floor, ceiling);
  const maximumDays = fit('maximumDays', minimumDays, ceiling);
  const defaultDays = fit('defaultDays', minimumDays, maximumDays);
  return {
    bounds: assertParticipantMemoryRetention({
      defaultDays,
      minimumDays,
      maximumDays,
    }),
    warnings,
  };
}
/** Retention actually applied: the organization's choice, otherwise the default, always inside the bounds. */
export function effectiveParticipantMemoryRetentionDays(
  chosen: number | null | undefined,
  bounds: ParticipantMemoryRetention,
): number {
  assertParticipantMemoryRetention(bounds);
  const days =
    chosen == null || !Number.isFinite(chosen) ? bounds.defaultDays : chosen;
  return Math.min(Math.max(days, bounds.minimumDays), bounds.maximumDays);
}

/** Versioned wording the participant consents to; a change of text needs a new version. */
export const participantMemoryConsentTerms = {
  version: '2026-12-05.1',
  text: {
    de: 'Ich willige ein, dass dieser Verein meine eigenen nicht gesundheitsbezogenen Fahrerdaten, die von mir genannten Fahrzeuge, gültige Unterlagen aus meinen Nennungen speichert, damit ich sie unabhängig von der Aufbewahrung einzelner Veranstaltungen bei späteren Nennungen übernehmen kann. Gesundheitsdaten und Daten Dritter werden nicht gespeichert. Die Daten werden nach 12 bis 36 Monaten ohne Nutzung gelöscht (Standard: 24 Monate). Daten anderer Personen werden nicht gespeichert. Ich kann die Einwilligung jederzeit widerrufen und die Daten löschen lassen; bestehende Nennungen bleiben davon unberührt.',
    en: 'I consent to this club storing my own non-health driver details, the vehicles I named, valid documents from my entries so that I can reuse them in later entries independently of individual event retention. Health data and third-party data are not stored. Data is deleted after 12 to 36 months of inactivity (default: 24 months). No data of other people is stored. I can withdraw this consent and have the data deleted at any time; existing entries are not affected.',
  },
} as const;

/**
 * Wordings whose consents are still honored. The current wording only narrows
 * the stored scope (no health data, no third-party data), so an open consent
 * given under the preceding wording keeps covering the remaining processing.
 * New consents are always recorded under the current version.
 */
export const participantMemoryHonoredWordingVersions: readonly string[] = [
  participantMemoryConsentTerms.version,
  '2026-11-27.2',
];
export const isHonoredParticipantMemoryWording = (version: string) =>
  participantMemoryHonoredWordingVersions.includes(version);

export type ParticipantMemoryBounds = ParticipantMemoryRetention;

export const participantMemoryDriverFields = [
  'firstName',
  'lastName',
  'dateOfBirth',
  'country',
  'phone',
  'street',
  'postalCode',
  'city',
  'bloodGroup',
  'licenseNumber',
  'licenseValidUntil',
  'emergencyContactName',
  'emergencyContactPhone',
] as const;
export const participantMemoryVehicleFields = [
  'make',
  'model',
  'year',
  'registration',
  'vin',
  'vehicleType',
  'displacementCc',
  'cylinders',
  'transponderNumber',
  'vehiclePassNumber',
  'ownerName',
] as const;
export const participantMemoryPassengerFields = [
  'firstName',
  'lastName',
  'email',
] as const;
export type ParticipantMemoryDriverField =
  (typeof participantMemoryDriverFields)[number];
export type ParticipantMemoryVehicleField =
  (typeof participantMemoryVehicleFields)[number];
export type ParticipantMemoryPassengerField =
  (typeof participantMemoryPassengerFields)[number];

export interface ParticipantMemoryFieldPreview {
  key: string;
  /** Sensitive identifiers are masked here; the full value is only returned when taken. */
  preview: string;
}
export interface ParticipantMemoryOffer {
  source: { eventName: string; eventStartsOn: string; capturedAt: string };
  driver: ParticipantMemoryFieldPreview[];
  vehicles: Array<{
    id: string;
    label: string;
    fields: ParticipantMemoryFieldPreview[];
  }>;
  passenger: ParticipantMemoryFieldPreview[];
  documents: Array<{
    id: string;
    typeKey: string;
    typeName: string;
    fileName: string;
    validUntil: string;
  }>;
}
export interface ParticipantMemoryView {
  consent: {
    granted: boolean;
    grantedAt: string | null;
    wordingVersion: string;
    terms?: { de: string; en: string };
  };
  /** Null without consent or without anything worth offering. */
  offer: ParticipantMemoryOffer | null;
}
export interface ParticipantMemoryTakeInput {
  eventSlug: string;
  driver?: readonly ParticipantMemoryDriverField[] | undefined;
  vehicles?:
    | ReadonlyArray<{
        id: string;
        fields: readonly ParticipantMemoryVehicleField[];
      }>
    | undefined;
  passenger?: readonly ParticipantMemoryPassengerField[] | undefined;
  /** Documents are attached to an entry the verified e-mail owns. */
  documents?: ReadonlyArray<{ id: string; entryId: string }> | undefined;
}
export interface ParticipantMemoryTaken {
  driver: Record<string, string | number | null>;
  vehicles: Array<{
    id: string;
    values: Record<string, string | number | null>;
  }>;
  passenger: Record<string, string | number | null>;
  documents: Array<{ id: string; entryId: string; entryDocumentId: string }>;
}
export interface ParticipantMemorySettings {
  enabled: boolean;
  retentionDays: number | null;
  effectiveRetentionDays: number;
  bounds: ParticipantMemoryRetention;
  /** Participants with stored data in this organization. */
  storedParticipants: number;
}
/** The verified e-mail a returning participant proved control over, in one organization. */
export interface ParticipantMemoryIdentity {
  organizationId: string;
  email: string;
}
export type ParticipantMemoryAccessPurpose = 'access' | 'delete';

export interface ParticipantMemoryRepository {
  /** Own stored vehicles and consent, independent of an open event. No take authority. */
  manage?(
    ctx: RequestContext,
    identity: ParticipantMemoryIdentity,
  ): Promise<ParticipantMemoryManagement | null>;
  settings(ctx: RequestContext): Promise<ParticipantMemorySettings>;
  configure(
    ctx: RequestContext,
    input: {
      enabled?: boolean | undefined;
      retentionDays?: number | null | undefined;
    },
  ): Promise<ParticipantMemorySettings & { purged: number }>;
  /** Always silent: queues a link only when this organization may offer something to this e-mail. */
  requestAccess(
    ctx: RequestContext,
    email: string,
    purpose: ParticipantMemoryAccessPurpose,
    locale: 'de' | 'en',
  ): Promise<void>;
  /** Single use. Returns a session token (hash only at rest) or null. */
  redeemAccess(ctx: RequestContext, token: string): Promise<string | null>;
  /** Single use. Deletes the memory of the organization that issued the link. */
  redeemDelete(ctx: RequestContext, token: string): Promise<boolean>;
  /** Organization administrators erase the memory of one person (e.g. on an Art. 17 request); audited. */
  eraseParticipant(
    ctx: RequestContext,
    email: string,
  ): Promise<{ removed: number }>;
  session(
    ctx: RequestContext,
    token: string,
  ): Promise<ParticipantMemoryIdentity | null>;
  endSession(ctx: RequestContext, token: string): Promise<void>;
  view(
    ctx: RequestContext,
    identity: ParticipantMemoryIdentity,
    eventSlug: string,
    locale?: 'de' | 'en',
  ): Promise<ParticipantMemoryView | null>;
  take(
    ctx: RequestContext,
    identity: ParticipantMemoryIdentity,
    input: ParticipantMemoryTakeInput,
  ): Promise<ParticipantMemoryTaken | null>;
  grantConsent(
    ctx: RequestContext,
    identity: ParticipantMemoryIdentity,
    wordingVersion: string,
  ): Promise<boolean>;
  revokeConsent(
    ctx: RequestContext,
    identity: ParticipantMemoryIdentity,
  ): Promise<void>;
}
