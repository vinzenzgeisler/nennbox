import {
  pgTable,
  boolean,
  uuid,
  text,
  date,
  timestamp,
  unique,
  check,
  integer,
  foreignKey,
  uniqueIndex,
  jsonb,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ParticipantLocale } from '@nennbox/contracts';
import { organizations, events, eventClasses } from './organization.js';

export const people = pgTable(
  'person',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    email: text('email'),
    emailNormalized: text('email_normalized'),
    dateOfBirth: date('date_of_birth'),
    country: text('country'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletionReason: text('deletion_reason'),
  },
  (t) => [
    unique('person_org_id_unique').on(t.organizationId, t.id),
    foreignKey({
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
      name: 'person_org_fk',
    }).onDelete('cascade'),
    check(
      'person_deleted_reason_check',
      sql`${t.deletedAt} is null or ${t.deletionReason} is not null`,
    ),
  ],
);
export const vehicles = pgTable(
  'vehicle',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    make: text('make').notNull(),
    model: text('model').notNull(),
    year: integer('year'),
    registration: text('registration'),
    vin: text('vin'),
    imageUrl: text('image_url'),
    vehicleType: text('vehicle_type'),
    displacementCc: integer('displacement_cc'),
    cylinders: integer('cylinders'),
    transponderNumber: text('transponder_number'),
    vehiclePassNumber: text('vehicle_pass_number'),
    ownerName: text('owner_name'),
    history: text('history'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletionReason: text('deletion_reason'),
  },
  (t) => [
    unique('vehicle_org_id_unique').on(t.organizationId, t.id),
    foreignKey({
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
      name: 'vehicle_org_fk',
    }).onDelete('cascade'),
    check(
      'vehicle_deleted_reason_check',
      sql`${t.deletedAt} is null or ${t.deletionReason} is not null`,
    ),
  ],
);
export const registrationGroups = pgTable(
  'registration_group',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    personId: uuid('person_id').notNull(),
    contactEmail: text('contact_email'),
    language: text('language').$type<ParticipantLocale>(),
    guardianName: text('guardian_name'),
    guardianEmail: text('guardian_email'),
    phone: text('phone'),
    bloodGroup: text('blood_group'),
    licenseNumber: text('license_number'),
    licenseValidUntil: date('license_valid_until'),
    street: text('street'),
    postalCode: text('postal_code'),
    city: text('city'),
    emergencyContactName: text('emergency_contact_name'),
    emergencyContactPhone: text('emergency_contact_phone'),
    publicationPreference: text('publication_preference'),
    customAnswers: jsonb('custom_answers')
      .$type<Record<string, string | boolean | { objectId: string }>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'registration_group_language_check',
      sql`${t.language} is null or ${t.language} in ('de','en','cs','pl')`,
    ),
    unique('registration_group_org_id_unique').on(t.organizationId, t.id),
    unique('registration_group_org_event_id_unique').on(
      t.organizationId,
      t.eventId,
      t.id,
    ),
    unique('registration_group_org_event_person_unique').on(
      t.organizationId,
      t.eventId,
      t.id,
      t.personId,
    ),
    foreignKey({
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
      name: 'registration_group_org_event_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.organizationId, t.personId],
      foreignColumns: [people.organizationId, people.id],
      name: 'registration_group_org_person_fk',
    }),
  ],
);
export const entries = pgTable(
  'entry',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id').notNull(),
    classId: uuid('class_id').notNull(),
    registrationGroupId: uuid('registration_group_id').notNull(),
    driverPersonId: uuid('driver_person_id').notNull(),
    vehicleId: uuid('vehicle_id').notNull(),
    spareVehicleId: uuid('spare_vehicle_id'),
    verificationStatus: text('verification_status')
      .notNull()
      .default('unverified'),
    acceptanceCategory: text('acceptance_category'),
    startFeeDeferred: boolean('start_fee_deferred').notNull().default(false),
    acceptanceStatus: text('acceptance_status').notNull().default('pending'),
    statusHints: jsonb('status_hints')
      .$type<Record<'double_starter' | 'passenger' | 'late_entry', boolean>>()
      .notNull()
      .default({ double_starter: false, passenger: false, late_entry: false }),
    workflowRevisionId: uuid('workflow_revision_id'),
    requestedStartNumber: text('requested_start_number'),
    assignedStartNumber: text('assigned_start_number'),
    waitlistPosition: integer('waitlist_position'),
    waitlistConfirmationDeadline: timestamp('waitlist_confirmation_deadline', {
      withTimezone: true,
    }),
    waitlistOfferSentAt: timestamp('waitlist_offer_sent_at', {
      withTimezone: true,
    }),
    orgaCode: text('orga_code').notNull(),
    priceSnapshotVersion: text('price_snapshot_version'),
    priceSnapshot: jsonb('price_snapshot').$type<
      import('@nennbox/core').PriceSnapshot | null
    >(),
    formSnapshotVersion: text('form_snapshot_version'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    revision: integer('revision').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletionReason: text('deletion_reason'),
  },
  (t) => [
    unique('entry_org_id_unique').on(t.organizationId, t.id),
    unique('entry_org_event_id_unique').on(t.organizationId, t.eventId, t.id),
    unique('entry_orga_code_unique').on(t.orgaCode),
    foreignKey({
      columns: [t.organizationId, t.eventId],
      foreignColumns: [events.organizationId, events.id],
      name: 'entry_org_event_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.organizationId, t.eventId, t.classId],
      foreignColumns: [
        eventClasses.organizationId,
        eventClasses.eventId,
        eventClasses.id,
      ],
      name: 'entry_org_class_fk',
    }),
    foreignKey({
      columns: [
        t.organizationId,
        t.eventId,
        t.registrationGroupId,
        t.driverPersonId,
      ],
      foreignColumns: [
        registrationGroups.organizationId,
        registrationGroups.eventId,
        registrationGroups.id,
        registrationGroups.personId,
      ],
      name: 'entry_org_group_fk',
    }),
    foreignKey({
      columns: [t.organizationId, t.driverPersonId],
      foreignColumns: [people.organizationId, people.id],
      name: 'entry_org_driver_fk',
    }),
    foreignKey({
      columns: [t.organizationId, t.vehicleId],
      foreignColumns: [vehicles.organizationId, vehicles.id],
      name: 'entry_org_vehicle_fk',
    }),
    foreignKey({
      columns: [t.organizationId, t.spareVehicleId],
      foreignColumns: [vehicles.organizationId, vehicles.id],
      name: 'entry_org_spare_vehicle_fk',
    }),
    check(
      'entry_spare_vehicle_distinct_check',
      sql`${t.spareVehicleId} is null or ${t.spareVehicleId} <> ${t.vehicleId}`,
    ),
    check(
      'entry_verification_status_check',
      sql`${t.verificationStatus} in ('unverified','verified')`,
    ),
    check(
      'entry_deleted_reason_check',
      sql`${t.deletedAt} is null or ${t.deletionReason} is not null`,
    ),
    uniqueIndex('entry_event_assigned_start_number_unique')
      .on(t.organizationId, t.eventId, t.assignedStartNumber)
      .where(
        sql`${t.assignedStartNumber} is not null and ${t.deletedAt} is null and entry_category_holds_place(${t.acceptanceCategory})`,
      ),
    uniqueIndex('entry_event_requested_start_number_unique')
      .on(t.organizationId, t.eventId, t.requestedStartNumber)
      .where(
        sql`${t.requestedStartNumber} is not null and ${t.deletedAt} is null and entry_category_holds_place(${t.acceptanceCategory})`,
      ),
  ],
);
