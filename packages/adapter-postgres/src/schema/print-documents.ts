import {
  check,
  foreignKey,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { events } from './organization.js';

export const eventPrintSettings = pgTable(
  'event_print_settings',
  {
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    waiverText: text('waiver_text').notNull(),
    stations: jsonb('stations').$type<string[]>().notNull(),
    fields: jsonb('fields').$type<string[]>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.eventId] }),
    check(
      'event_print_settings_stations_check',
      sql`jsonb_typeof(${t.stations}) = 'array' and ${t.stations} <@ '["paperwork","technical","transponder"]'::jsonb`,
    ),
    check(
      'event_print_settings_fields_check',
      sql`jsonb_typeof(${t.fields}) = 'array' and ${t.fields} <@ '["startNumber","class","vehicle","driver","orgaCode"]'::jsonb`,
    ),
    foreignKey({
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
      name: 'event_print_settings_event_fk',
    }).onDelete('cascade'),
  ],
);
