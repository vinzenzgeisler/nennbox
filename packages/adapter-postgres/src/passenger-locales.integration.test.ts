import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { participantLocales, type ParticipantLocale } from '@nennbox/contracts';
import {
  createRequestContext,
  organizationId,
  staticCanonicalOrigin,
} from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { organizations, events, eventClasses } from './schema/organization.js';
import {
  people,
  vehicles,
  registrationGroups,
  entries,
} from './schema/entries.js';
import {
  entryPassengers,
  entryPassengerLinks,
  entryPassengerConsentEvidence,
} from './schema/passengers.js';
import { createPassengerAdminRepository } from './passenger-admin.js';
import { createPassengerPublicRepository } from './passenger-public.js';
import { loadPassengerDetails } from './passenger-detail.js';
import { emailOutbox } from './mail-schema.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const text = 'Authored participation text';
const hash = createHash('sha256').update(text).digest('hex');
const details = {
  firstName: 'Locale',
  lastName: 'Passenger',
  dateOfBirth: '1990-01-01',
};

describe.skipIf(!url)('passenger locale persistence', () => {
  it.each(participantLocales)(
    'inherits %s from the driver, enforces offered languages and retains exact consent evidence',
    async (language) => {
      const { db, pool } = await createDatabase(url!);
      let orgId: string | undefined;
      try {
        const [org] = await db
          .insert(organizations)
          .values({
            slug: 'passenger-locale-' + crypto.randomUUID(),
            name: 'Locale fixture',
            timezone: 'UTC',
            locale: 'de',
            registrationFormConfig: { features: { passenger: true } },
          })
          .returning();
        orgId = org!.id;
        const organization = org!.id;
        const [event] = await db
          .insert(events)
          .values({
            organizationId: organization,
            slug: 'locales',
            name: 'Locale event',
            startsOn: '2030-06-01',
            endsOn: '2030-06-02',
            languages: [language],
          })
          .returning();
        // Prepared legal languages are not yet exposed by the event editor; seed exact authored text.
        await pool.query(
          'UPDATE event SET consent_terms=$1::jsonb WHERE id=$2',
          [
            JSON.stringify([
              {
                key: 'participation',
                version: '1',
                language,
                text,
                hash,
                required: true,
              },
            ]),
            event!.id,
          ],
        );
        const [klass] = await db
          .insert(eventClasses)
          .values({
            organizationId: organization,
            eventId: event!.id,
            code: 'PASS',
            name: 'Passenger',
            vehicleType: 'car',
            passengerMode: 'optional',
          })
          .returning();
        const [driver] = await db
          .insert(people)
          .values({
            organizationId: organization,
            firstName: 'Unique',
            lastName: 'Driver',
          })
          .returning();
        const [vehicle] = await db
          .insert(vehicles)
          .values({ organizationId: organization, make: 'NSU', model: 'TT' })
          .returning();
        const [group] = await db
          .insert(registrationGroups)
          .values({
            organizationId: organization,
            eventId: event!.id,
            personId: driver!.id,
            language,
          })
          .returning();
        const [entry] = await db
          .insert(entries)
          .values({
            organizationId: organization,
            eventId: event!.id,
            classId: klass!.id,
            driverPersonId: driver!.id,
            vehicleId: vehicle!.id,
            registrationGroupId: group!.id,
            orgaCode: crypto.randomUUID(),
          })
          .returning();
        const ctx = createRequestContext({
          deploymentMode: 'community',
          organizationId: organizationId(organization),
          permissions: new Set(['entry:write']),
          capabilities: new Set(),
          correlationId: crypto.randomUUID(),
        });
        const admin = createPassengerAdminRepository(db, {
          canonicalOrigin: staticCanonicalOrigin(
            'https://passenger-locales.example.test',
          ),
        });
        const publicRepo = createPassengerPublicRepository(db);
        expect(await admin.add(ctx, entry!.id, details, 'Locale test')).toEqual(
          { status: 'created' },
        );
        const [passenger] = await db
          .select()
          .from(entryPassengers)
          .where(eq(entryPassengers.entryId, entry!.id));
        expect(passenger!.language).toBe(language);
        const link = await admin.issueLink(
          ctx,
          entry!.id,
          {
            email: 'passenger-locale-' + crypto.randomUUID() + '@example.test',
          },
          'Locale test',
        );
        expect(link.status).toBe('created');
        if (link.status !== 'created')
          throw new Error('Expected personal link');
        expect(link.mailQueued).toBe(true);
        expect(
          await db
            .select({ locale: emailOutbox.locale })
            .from(emailOutbox)
            .where(eq(emailOutbox.organizationId, organization)),
        ).toEqual([{ locale: language }]);
        const token = new URL(link.url).searchParams.get('token')!;
        expect(await publicRepo.resolve(ctx, token)).toMatchObject({
          language,
          terms: [{ language, text }],
        });
        const evidence = () =>
          db
            .select()
            .from(entryPassengerConsentEvidence)
            .where(
              eq(entryPassengerConsentEvidence.passengerId, passenger!.id),
            );
        const savedLink = async () =>
          (
            await db
              .select()
              .from(entryPassengerLinks)
              .where(eq(entryPassengerLinks.passengerId, passenger!.id))
          )[0]!;
        const acceptances = [{ key: 'participation', version: '1', hash }];
        const other: ParticipantLocale = language === 'de' ? 'en' : 'de';
        await db
          .update(events)
          .set({ languages: [other] })
          .where(eq(events.id, event!.id));
        expect(await publicRepo.resolve(ctx, token)).toBeNull();
        expect(
          await publicRepo.complete(ctx, token, language, details, acceptances),
        ).toBe('unavailable');
        expect((await savedLink()).usedAt).toBeNull();
        expect(await evidence()).toHaveLength(0);
        expect(
          (
            await db
              .select()
              .from(entryPassengers)
              .where(eq(entryPassengers.id, passenger!.id))
          )[0],
        ).toMatchObject({ language, completedAt: null });
        await db
          .update(events)
          .set({ languages: [language, other] })
          .where(eq(events.id, event!.id));
        expect(
          await publicRepo.complete(ctx, token, other, details, acceptances),
        ).toBe('terms_mismatch');
        expect((await savedLink()).usedAt).toBeNull();
        expect(
          await publicRepo.complete(ctx, token, language, details, acceptances),
        ).toBe('completed');
        expect((await savedLink()).usedAt).not.toBeNull();
        expect(await evidence()).toMatchObject([
          { language, textSnapshot: text, textHash: hash },
        ]);
        const projection = await loadPassengerDetails(db, ctx, [entry!.id]);
        expect(projection.passengers.get(entry!.id)?.consents).toMatchObject([
          { language, text },
        ]);
        await expect(
          db
            .update(entryPassengers)
            .set({ language: 'fr' as ParticipantLocale })
            .where(
              and(
                eq(entryPassengers.organizationId, organization),
                eq(entryPassengers.id, passenger!.id),
              ),
            ),
        ).rejects.toThrow();
      } finally {
        try {
          if (orgId) {
            for (const table of [
              emailOutbox,
              entries,
              registrationGroups,
              eventClasses,
              events,
              people,
              vehicles,
            ])
              await db.delete(table).where(eq(table.organizationId, orgId));
            await db.delete(organizations).where(eq(organizations.id, orgId));
          }
        } finally {
          await pool.end();
        }
      }
    },
  );
});
