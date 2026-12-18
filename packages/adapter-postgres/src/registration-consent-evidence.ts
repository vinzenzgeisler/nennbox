import type { ParticipantLocale } from '@nennbox/contracts';
import { consentEvidence } from './schema/forms.js';
import type { TransactionDatabase } from './database.js';
import type { ConsentTerm } from './consent-terms.js';

export async function persistConsentEvidence(
  tx: TransactionDatabase,
  context: {
    organizationId: string;
    eventId: string;
    groupId: string;
    language: ParticipantLocale;
    receivedAt: Date;
  },
  terms: readonly ConsentTerm[],
) {
  for (const term of terms)
    await tx.insert(consentEvidence).values({
      organizationId: context.organizationId,
      eventId: context.eventId,
      registrationGroupId: context.groupId,
      textKey: term.key,
      textVersion: term.version,
      language: context.language,
      textHash: term.hash,
      textSnapshot: term.text,
      requiredSnapshot: term.required !== false,
      acceptedAt: context.receivedAt,
    });
}
