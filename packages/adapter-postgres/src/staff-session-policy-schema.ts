import { sql } from 'drizzle-orm';
import { check, integer, pgTable, uuid } from 'drizzle-orm/pg-core';
import { organizations } from './schema/organization.js';

export const staffSessionPolicies = pgTable(
  'staff_session_policy',
  {
    organizationId: uuid('organization_id')
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    idleTimeoutHours: integer('idle_timeout_hours').notNull().default(168),
    absoluteTimeoutDays: integer('absolute_timeout_days').notNull().default(30),
  },
  (t) => [
    check(
      'staff_session_policy_idle_check',
      sql`${t.idleTimeoutHours} in (12,24,168,720)`,
    ),
    check(
      'staff_session_policy_absolute_check',
      sql`${t.absoluteTimeoutDays} between 1 and 90`,
    ),
  ],
);
