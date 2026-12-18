import { and, desc, eq } from 'drizzle-orm';
import {
  participantMemoryConsentTerms,
  isHonoredParticipantMemoryWording,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from '../../database.js';
import { organizationLegalTexts } from '../../legal-text-schema.js';

export async function currentMemoryTerms(
  db: Database | TransactionDatabase,
  organizationId: string,
) {
  const [row] = await db
    .select()
    .from(organizationLegalTexts)
    .where(
      and(
        eq(organizationLegalTexts.organizationId, organizationId),
        eq(organizationLegalTexts.kind, 'memory'),
      ),
    )
    .orderBy(desc(organizationLegalTexts.sequence))
    .limit(1);
  return row
    ? { version: 'org:' + row.id, text: { de: row.text, en: row.text } }
    : participantMemoryConsentTerms;
}
export function honorsMemoryVersion(
  current: { version: string },
  version: string,
): boolean {
  return current.version.startsWith('org:')
    ? version === current.version
    : isHonoredParticipantMemoryWording(version);
}
