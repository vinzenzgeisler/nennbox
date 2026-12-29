import { z } from 'zod';
import { apiRequest } from '../remote/apiRequest.js';
import { request, type EntryQuery } from '../entries/AdminEntriesModel.js';

export const PrintSettingsSchema = z.object({
  waiverText: z.string(),
  stations: z.array(z.string()),
  fields: z.array(z.string()),
  waiverMode: z.enum(['on_site', 'advance', 'off']).default('advance'),
});
export type PrintSettings = z.infer<typeof PrintSettingsSchema>;
export type PrintKind = 'waiver_pdf' | 'stamp_card_pdf';
export const PRINT_LABELS: Record<PrintKind, string> = {
  waiver_pdf: 'Haftverzicht',
  stamp_card_pdf: 'Stempelkarten',
};
export const STATIONS = {
  paperwork: 'Papierabnahme',
  technical: 'Technische Abnahme',
  transponder: 'Transponder',
};
export const FIELDS = {
  startNumber: 'Startnummer',
  class: 'Klasse',
  vehicle: 'Fahrzeug',
  driver: 'Fahrer',
  orgaCode: 'Orga-Code',
};
export const printPath = (eventId: string) =>
  `/admin/events/${encodeURIComponent(eventId)}`;
export const loadPrintSettings = (eventId: string, signal: AbortSignal) =>
  apiRequest(`${printPath(eventId)}/print-settings`, PrintSettingsSchema, {
    signal,
  });

export function printFilters(query?: EntryQuery) {
  if (!query) return {};
  return Object.fromEntries(
    [
      'classId',
      'acceptanceStatus',
      'verificationStatus',
      'paymentStatus',
      'waiverReceived',
      'search',
    ].flatMap((key) => {
      const value = query[key as keyof EntryQuery]?.trim();
      return value
        ? [
            [key, key === 'waiverReceived' ? value === 'true' : value] as [
              string,
              string | boolean,
            ],
          ]
        : [];
    }),
  );
}
export async function savePrintSettings(
  eventId: string,
  settings: PrintSettings,
  signal: AbortSignal,
) {
  const response = await request(`${printPath(eventId)}/print-settings`, {
    method: 'PUT',
    body: JSON.stringify(settings),
    signal,
  });
  if (!response.ok)
    throw new Error('Druckeinstellungen konnten nicht gespeichert werden.');
}

/** The same normalized snapshot identifies both the queued job and its UI scope. */
export function printRequest(
  eventId: string,
  kind: PrintKind,
  query?: EntryQuery,
  entryId?: string,
  selection?: readonly string[],
  acceptedOnly = false,
) {
  const body = JSON.stringify({
    kind,
    ...(entryId
      ? { entryId }
      : selection
        ? { entryIds: [...new Set(selection)].sort() }
        : acceptedOnly
          ? { acceptedOnly: true }
          : { filters: printFilters(query) }),
  });
  return { body, key: JSON.stringify([eventId, body]) };
}
