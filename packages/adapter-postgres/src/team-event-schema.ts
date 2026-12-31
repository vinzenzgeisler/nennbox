import { pgTable, uuid, primaryKey, foreignKey } from 'drizzle-orm/pg-core';
import { events, organizationMemberships } from './schema/organization.js';
import { teamInvitations } from './team-schema.js';

/** The membership's existing (organization, identity) key is its stable identifier. */
export const membershipEventScopes = pgTable(
  'membership_event_scope',
  {
    organizationId: uuid('organization_id').notNull(),
    userIdentityId: uuid('user_identity_id').notNull(),
    eventId: uuid('event_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userIdentityId, t.eventId] }),
    foreignKey({
      name: 'membership_event_scope_member_fk',
      columns: [t.organizationId, t.userIdentityId],
      foreignColumns: [
        organizationMemberships.organizationId,
        organizationMemberships.userIdentityId,
      ],
    }).onDelete('cascade'),
    foreignKey({
      name: 'membership_event_scope_event_fk',
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
    }).onDelete('cascade'),
  ],
);

export const teamInvitationEvents = pgTable(
  'team_invitation_event',
  {
    organizationId: uuid('organization_id').notNull(),
    invitationId: uuid('invitation_id').notNull(),
    eventId: uuid('event_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.invitationId, t.eventId] }),
    foreignKey({
      name: 'team_invitation_event_invitation_fk',
      columns: [t.organizationId, t.invitationId],
      foreignColumns: [teamInvitations.organizationId, teamInvitations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'team_invitation_event_event_fk',
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
    }).onDelete('cascade'),
  ],
);
