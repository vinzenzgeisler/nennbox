import type { RequestContext } from './context.js';
import type { EntryExportFilters } from './artifact-model.js';
import { defaultWaiverMode, type WaiverMode } from './waiver-mode.js';
import { defaultWaiverText } from './print-waiver-text.js';

export const printStationKeys = [
  'paperwork',
  'technical',
  'transponder',
] as const;
export const printFieldKeys = [
  'startNumber',
  'class',
  'vehicle',
  'driver',
  'orgaCode',
] as const;

export interface PrintDocumentSettings {
  readonly waiverText: string;
  readonly stations: string[];
  readonly fields: string[];
  /** Event-level waiver handling; stored on the event, not in the print settings row. */
  readonly waiverMode: WaiverMode;
}

export function defaultPrintDocumentSettings(): PrintDocumentSettings {
  return {
    waiverText: defaultWaiverText,
    stations: [...printStationKeys],
    fields: [...printFieldKeys],
    waiverMode: defaultWaiverMode,
  };
}

export interface PrintEntryFilters extends EntryExportFilters {
  readonly entryId?: string;
  readonly waiverReceived?: boolean;
}

export interface PrintDocumentEntry {
  readonly entryId: string;
  readonly driverName: string;
  readonly codriverName: string | null;
  readonly driverBirthDate: string | null;
  readonly codriverBirthDate: string | null;
  readonly vehicle: string;
  readonly className: string;
  readonly startNumber: string | null;
  readonly orgaCode: string;
}

export interface PrintDocumentRepository {
  /** Missing/foreign events return null; existing unconfigured events return defaults. */
  getSettings(
    ctx: RequestContext,
    eventId: string,
  ): Promise<PrintDocumentSettings | null>;
  /** False for missing/foreign events; never creates a configuration for another tenant. */
  saveSettings(
    ctx: RequestContext,
    eventId: string,
    settings: Omit<PrintDocumentSettings, 'waiverMode'> & {
      /** Omitted: keep the stored mode. */
      readonly waiverMode?: WaiverMode | undefined;
    },
  ): Promise<boolean>;
  listEntries(
    ctx: RequestContext,
    eventId: string,
    filters: PrintEntryFilters,
  ): Promise<readonly PrintDocumentEntry[]>;
  /** False for missing/foreign/deleted entries or an event mismatch. */
  markWaiver(
    ctx: RequestContext,
    eventId: string,
    entryId: string,
    received: boolean,
  ): Promise<boolean>;
}
