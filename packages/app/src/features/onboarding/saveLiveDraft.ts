import { z } from 'zod';
import { createEventSetup } from '../event-setup/createEventSetup.js';
import {
  listEvents,
  loadEvent,
  request,
  type SetupDraft,
  type SetupEvent,
} from '../event-setup/eventSetupApi.js';
import { saveRecipient } from '../event-setup/eventRecipientApi.js';
import { invalidateRegistrationConfig } from '../registration/useRegistrationConfig.js';
import type { LivePayments } from './liveDraft.js';

/** The caller retains the created ID before subsequent requests, including on failure. */
export async function saveLiveDraft(
  draft: SetupDraft,
  payments: LivePayments,
  remember: (event: SetupEvent) => void,
): Promise<SetupEvent> {
  let event: SetupEvent;
  if (draft.id) event = await loadEvent(draft.id);
  else {
    try {
      event = await createEventSetup(draft);
    } catch (error) {
      if (error instanceof Error && 'status' in error) throw error;
      // A lost response must not produce another event. The unique slug is the
      // request's stable identity; never adopt somebody else's different event.
      const rows = await listEvents();
      const match = rows.find((row) => row.slug === draft.slug);
      if (!match) throw error;
      const recovered = await loadEvent(match.id);
      if (
        recovered.name !== draft.name ||
        recovered.startsOn.slice(0, 10) !== draft.startsOn ||
        recovered.endsOn.slice(0, 10) !== draft.endsOn ||
        recovered.status !== 'draft'
      )
        throw error;
      event = recovered;
    }
  }
  remember(event);
  if (draft.accountName.trim() || draft.iban.trim()) await saveRecipient(draft);
  await request(
    `/admin/events/${encodeURIComponent(event.id)}/registration-form-config`,
    z.unknown(),
    {
      method: 'PUT',
      body: JSON.stringify({ payments }),
    },
  );
  invalidateRegistrationConfig();
  return event;
}
