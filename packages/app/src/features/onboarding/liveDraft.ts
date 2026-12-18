import {
  defaultRegistrationFormConfig,
  type RegistrationFormConfig,
} from '@nennbox/contracts';
import { initialState } from '../event-setup/eventSetupState.js';
import { loadSetupDraft } from '../event-setup/loadSetupDraft.js';
import { loadRecipient } from '../event-setup/eventRecipientApi.js';
import { type SetupDraft } from '../event-setup/eventSetupApi.js';
import { adminFetch } from '../../auth.js';
import {
  RegistrationFormConfigSchema,
  RegistrationFormConfigPatchSchema,
} from '@nennbox/contracts';

/** Deliberate allowlist: no entries, drivers, IDs, consents, dates or lifecycle state. */
export function templateDraft(source: SetupDraft): SetupDraft {
  return {
    ...initialState().draft,
    organizerName: source.organizerName,
    organizerAddress: source.organizerAddress,
    arrivalNotes: source.arrivalNotes,
    paddockNotes: source.paddockNotes,
    terms: source.terms,
    ...(source.languages ? { languages: source.languages } : {}),
    ...(source.translations ? { translations: source.translations } : {}),
    classes: source.classes.map((item) => ({
      name: item.name,
      ...(item.translations ? { translations: item.translations } : {}),
      code: item.code,
      fee: item.fee,
      vehicleType: item.vehicleType,
      maxParticipants: item.maxParticipants ?? null,
      passengerMode: item.passengerMode ?? 'optional',
      additionalEntryAdjustmentCents: item.additionalEntryAdjustmentCents ?? 0,
    })),
  };
}

export async function loadLiveDraft(templateId: string, signal: AbortSignal) {
  let draft = initialState().draft;
  const orgResponse = await adminFetch(
    '/admin/organization/registration-form-config',
    { signal, cache: 'no-store' },
  );
  if (!orgResponse.ok)
    throw new Error('Zahlungseinstellungen konnten nicht geladen werden.');
  let payments = {
    ...defaultRegistrationFormConfig.payments,
    ...RegistrationFormConfigSchema.parse((await orgResponse.json()).config)
      .payments,
  };
  if (templateId) {
    const source = await loadSetupDraft(templateId, signal);
    draft = templateDraft(source.draft);
    const response = await adminFetch(
      `/admin/events/${encodeURIComponent(templateId)}/registration-form-config`,
      { signal, cache: 'no-store' },
    );
    if (response.status !== 404) {
      if (!response.ok) throw new Error('Vorlage konnte nicht geladen werden.');
      const config = RegistrationFormConfigPatchSchema.parse(
        (await response.json()).config,
      );
      payments = { ...payments, ...config.payments };
    }
  }
  const { recipient } = await loadRecipient(signal);
  if (recipient)
    draft = {
      ...draft,
      accountName: recipient.accountName,
      recipientAddress: recipient.address ?? '',
      iban: recipient.iban,
      bic: recipient.bic ?? '',
    };
  return { draft, payments };
}
export type LivePayments = RegistrationFormConfig['payments'];
