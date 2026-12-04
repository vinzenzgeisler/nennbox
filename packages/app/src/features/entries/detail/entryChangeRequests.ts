import { z } from 'zod';
import { EntryChangeSchema, type ChangeRightKey } from '@nennbox/contracts';
import { adminFetch } from '../../../auth.js';
import { apiRequest } from '../../remote/apiRequest.js';

export const changeFieldLabels: Record<ChangeRightKey, string> = {
  firstName: 'Vorname',
  lastName: 'Nachname',
  dateOfBirth: 'Geburtsdatum',
  country: 'Land',
  phone: 'Telefon',
  street: 'Straße',
  postalCode: 'Postleitzahl',
  city: 'Ort',
  emergencyContact: 'Notfallkontakt',
  licenseNumber: 'Lizenznummer',
  bloodGroup: 'Blutgruppe',
  make: 'Marke',
  model: 'Modell',
  year: 'Baujahr',
  displacement: 'Hubraum (cm³)',
  cylinders: 'Zylinder',
  transponderNumber: 'Transpondernummer',
  vehiclePassNumber: 'Wagenpassnummer',
  owner: 'Eigentümer',
  history: 'Fahrzeughistorie',
};

export function changeValueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number')
    return String(value);
  if (typeof value === 'object' && 'name' in value && 'phone' in value)
    return [value.name, value.phone].filter(Boolean).join(' · ') || '—';
  return '—';
}

export function loadEntryChanges(entryId: string, signal: AbortSignal) {
  return apiRequest(
    `/admin/entries/${encodeURIComponent(entryId)}/changes`,
    z.object({ items: z.array(EntryChangeSchema) }),
    { signal },
  );
}

export async function decideEntryChange(
  id: string,
  decision: 'accept' | 'reject',
  reason: string,
  signal: AbortSignal,
) {
  const response = await adminFetch(
    `/admin/entry-changes/${encodeURIComponent(id)}/decision`,
    {
      method: 'POST',
      credentials: 'same-origin',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }),
    },
  );
  if (response.ok) return;
  const body: unknown = await response.json().catch(() => null);
  const code =
    body && typeof body === 'object' && 'error' in body ? body.error : null;
  throw new Error(
    response.status === 401
      ? 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'
      : response.status === 403
        ? 'Du darfst Änderungsanfragen nicht entscheiden.'
        : response.status === 404
          ? 'Diese Änderungsanfrage wurde nicht gefunden. Bitte aktualisieren.'
          : code === 'already_decided'
            ? 'Diese Anfrage wurde inzwischen entschieden oder zurückgezogen. Bitte aktualisieren.'
            : code === 'stale'
              ? 'Die Angabe wurde inzwischen geändert. Bitte lehne die veraltete Anfrage ab und kläre den aktuellen Wert mit dem Teilnehmer.'
              : code === 'consent'
                ? 'Die Einwilligung für diese Gesundheitsangabe fehlt. Die Anfrage kann nicht übernommen werden.'
                : code === 'person_shared'
                  ? 'Diese Person wird in mehreren Nennungen verwendet. Ihre Stammdaten können hier nicht geändert werden.'
                  : 'Die Entscheidung konnte nicht gespeichert werden. Bitte aktualisiere die Anfragen, bevor du es erneut versuchst.',
  );
}
