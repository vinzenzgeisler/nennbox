import {
  pgTable,
  uuid,
  text,
  timestamp,
  bigserial,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations } from './schema/organization.js';
import type { LegalTextKind } from '@nennbox/core';

export const organizationLegalTexts = pgTable(
  'organization_legal_text',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sequence: bigserial('sequence', { mode: 'number' }).notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    kind: text('kind').notNull().$type<LegalTextKind>(),
    language: text('language').$type<import('@nennbox/contracts').ParticipantLocale>().notNull().default('de'),
    templateVersion: text('template_version').notNull(),
    text: text('text').notNull(),
    actor: text('actor').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('organization_legal_text_latest_idx').on(
      t.organizationId,
      t.kind,
      t.sequence,
    ),
    check(
      'organization_legal_text_kind_check',
      sql`${t.kind} in ('privacy','terms','imprint','health','media','memory','waiver')`,
    ),
  ],
);
