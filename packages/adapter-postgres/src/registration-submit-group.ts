import { hasRequiredLegalTranslations } from '@nennbox/contracts';
import { registrationLegalTerms } from './legal-texts.js';
import {
  RegistrationUnavailable,
  mapRegistrationContactDetails,
  type RequestContext,
} from '@nennbox/core';
import { eq, and, sql } from 'drizzle-orm';
import { registrationGroups } from './schema/entries.js';
import { registrationFormUploads } from './schema/forms.js';
import { matchAcceptedTerms } from './consent-terms.js';
import type {
  RegistrationFileUploadReference,
  RegistrationSubmissionEvent,
  RegistrationSubmissionTransaction,
} from './registration-submit-types.js';
import type { PublicRegistrationPayload } from './registration-settings.js';

export async function createRegistrationGroup(args: {
  tx: RegistrationSubmissionTransaction;
  ctx: RequestContext;
  event: RegistrationSubmissionEvent;
  payload: PublicRegistrationPayload;
  personId: string;
  needsGuardian: boolean;
  safeCustomAnswers: Record<string, string | boolean | { objectId: string }>;
  customFileUploads: RegistrationFileUploadReference[];
  receivedAt: Date;
}): Promise<{
  groupId: string;
  selectedTerms: NonNullable<RegistrationSubmissionEvent['consentTerms']>;
}> {
  const {
    tx,
    ctx,
    event,
    payload,
    personId,
    needsGuardian,
    safeCustomAnswers,
    customFileUploads,
    receivedAt,
  } = args;
  const legalTerms = await registrationLegalTerms(tx, ctx.organizationId, event.consentTerms ?? []);
  if (!event.languages.includes(payload.language) || !hasRequiredLegalTranslations(legalTerms, payload.language)) throw new RegistrationUnavailable('terms-required');
  const matched = matchAcceptedTerms(
    legalTerms,
    payload.consents,
    payload.language,
  );
  if ('error' in matched) throw new RegistrationUnavailable(matched.error);
  const selectedTerms = matched.terms;
  // Health data (blood group, emergency contact) is stored only with the participant's own consent.
  const givesHealthData = [
    payload.person.bloodGroup,
    payload.person.emergencyContactName,
    payload.person.emergencyContactPhone,
  ].some((value) => typeof value === 'string' && value.trim() !== '');
  if (givesHealthData && !selectedTerms.some((term) => term.key === 'health'))
    throw new RegistrationUnavailable('health-consent-required');
  const [priorGroup] = await tx
    .select({ id: registrationGroups.id })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, ctx.organizationId),
        eq(registrationGroups.eventId, event.id),
        eq(registrationGroups.personId, personId),
      ),
    )
    .limit(1);
  if (priorGroup) throw new RegistrationUnavailable('prior-group');
  const [group] = await tx
    .insert(registrationGroups)
    .values({
      organizationId: ctx.organizationId,
      eventId: event.id,
      personId,
      contactEmail: payload.person.email.trim(),
      language: payload.language,
      guardianName: needsGuardian ? payload.person.guardianName!.trim() : null,
      guardianEmail: needsGuardian
        ? payload.person.guardianEmail!.trim()
        : null,
      customAnswers: safeCustomAnswers,
      // Contact data belongs to this registration, never to the organization-wide person.
      ...mapRegistrationContactDetails(payload.person),
    })
    .returning({ id: registrationGroups.id });
  if (!group) throw new Error('Registration group insert failed');
  for (const upload of customFileUploads) {
    const [consumed] = await tx
      .update(registrationFormUploads)
      .set({ registrationGroupId: group.id, consumedAt: receivedAt })
      .where(
        and(
          eq(registrationFormUploads.organizationId, ctx.organizationId),
          eq(registrationFormUploads.eventId, event.id),
          eq(registrationFormUploads.fieldKey, upload.fieldKey),
          eq(registrationFormUploads.objectId, upload.objectId),
          eq(registrationFormUploads.uploadTokenHash, upload.tokenHash),
          sql`${registrationFormUploads.consumedAt} is null`,
        ),
      )
      .returning({ id: registrationFormUploads.id });
    if (!consumed) throw new RegistrationUnavailable('upload-missing');
  }
  return { groupId: group.id, selectedTerms };
}
