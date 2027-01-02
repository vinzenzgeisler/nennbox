import {
  participantLocales,
  PublicRegistrationResponseSchema,
} from '@nennbox/contracts';
import {
  createRequestContext,
  organizationId,
  staticCanonicalOrigin,
} from '@nennbox/core';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { runMigrations } from 'graphile-worker';
import { describe, expect, it } from 'vitest';
import {
  createDatabase,
  createPublicRegistrationService,
  organizations,
  events,
  eventClasses,
} from './index.js';
import { registrationGroups } from './schema/entries.js';
import { publicEntrySubmissions } from './schema/public-registration.js';
import { entryPassengers } from './schema/passengers.js';
import { consentEvidence, registrationFormDrafts } from './schema/forms.js';
import { emailOutbox } from './mail-schema.js';
import { eventClassPricingRules } from './schema/billing.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

describe.skipIf(!url)('prepared registration locale propagation', () => {
  it.each(participantLocales)(
    'retains actual %s through draft, submission and stored replay',
    async (language) => {
      await runMigrations({ connectionString: url! });
      const { db, pool } = await createDatabase(url!);
      const suffix = crypto.randomUUID();
      try {
        const [org] = await db
          .insert(organizations)
          .values({
            slug: 'locale-propagation-' + suffix,
            name: 'Locale propagation',
            timezone: 'UTC',
            locale: 'de',
            registrationFormConfig: { features: { passenger: true } },
          })
          .returning();
        const terms = participantLocales.map((locale) => ({
          key: 'participation',
          version: '1',
          language: locale,
          text: 'Original terms ' + locale,
          hash: hash('Original terms ' + locale),
          required: true,
        }));
        const term = terms.find((item) => item.language === language)!;
        const [event] = await db
          .insert(events)
          .values({
            organizationId: org!.id,
            slug: 'locales',
            name: 'Locales',
            startsOn: '2030-06-01',
            endsOn: '2030-06-02',
            status: 'open',
            languages: [language],
            consentTerms: terms,
          })
          .returning();
        const [klass] = await db
          .insert(eventClasses)
          .values({
            organizationId: org!.id,
            eventId: event!.id,
            code: 'A',
            name: 'A',
            vehicleType: 'car',
            passengerMode: 'optional',
          })
          .returning();
        await db.insert(eventClassPricingRules).values({
          organizationId: org!.id,
          eventId: event!.id,
          classId: klass!.id,
          baseCents: 0,
        });
        const ctx = createRequestContext({
          deploymentMode: 'community',
          organizationId: organizationId(org!.id),
          permissions: new Set(),
          capabilities: new Set(),
          correlationId: suffix,
        });
        const service = createPublicRegistrationService(db, {
          canonicalOrigin: staticCanonicalOrigin(
            'https://locale-propagation.example.test',
          ),
        });
        const email = 'locale-driver-' + suffix + '@example.test';
        const draft = { firstName: 'Saved', lastName: language };
        await service.saveDraft(ctx, event!.slug, email, language, draft);
        const [saved] = await db
          .select()
          .from(registrationFormDrafts)
          .where(eq(registrationFormDrafts.eventId, event!.id));
        const [resumeMail] = await db
          .select()
          .from(emailOutbox)
          .where(eq(emailOutbox.organizationId, org!.id));
        expect(saved!.language).toBe(language);
        expect(resumeMail!.locale).toBe(language);
        const token = new URL(resumeMail!.variables.resumeUrl!).hash.slice(
          '#token='.length,
        );
        // Removal rejects without consuming the token; no fallback to another offered language.
        const other = language === 'de' ? 'en' : 'de';
        await db
          .update(events)
          .set({ languages: [other] })
          .where(eq(events.id, event!.id));
        await expect(service.resumeDraft(ctx, token)).rejects.toMatchObject({
          reason: 'language-not-offered',
        });
        expect(
          (
            await db
              .select()
              .from(registrationFormDrafts)
              .where(eq(registrationFormDrafts.id, saved!.id))
          )[0]!.consumedAt,
        ).toBeNull();
        await db
          .update(events)
          .set({ languages: [language] })
          .where(eq(events.id, event!.id));
        expect(await service.resumeDraft(ctx, token)).toMatchObject({
          language,
          draft,
        });
        expect(await service.resumeDraft(ctx, token)).toBeNull();
        const payload = {
          submissionId: crypto.randomUUID(),
          formVersion: '1.0' as const,
          eventSlug: event!.slug,
          language,
          person: {
            firstName: 'Locale',
            lastName: 'Driver',
            email,
            dateOfBirth: '1990-01-01',
          },
          entries: [
            {
              classId: klass!.id,
              vehicle: {
                make: 'Test',
                model: 'Test',
                year: null,
                registration: null,
              },
              passenger: {
                firstName: 'Locale',
                lastName: 'Passenger',
                email: 'locale-passenger-' + suffix + '@example.test',
              },
            },
          ],
          consents: [
            {
              key: term.key,
              version: term.version,
              hash: term.hash,
              accepted: true as const,
            },
          ],
        };
        const foreign = terms.find((item) => item.language === other)!;
        await expect(
          service.submit(ctx, event!.slug, {
            ...payload,
            consents: [{ ...payload.consents[0]!, hash: foreign.hash }],
          }),
        ).rejects.toMatchObject({ reason: 'terms-mismatch' });
        expect(
          await db
            .select()
            .from(registrationGroups)
            .where(eq(registrationGroups.eventId, event!.id)),
        ).toHaveLength(0);
        expect(
          await db
            .select()
            .from(consentEvidence)
            .where(eq(consentEvidence.eventId, event!.id)),
        ).toHaveLength(0);
        const response = await service.submit(ctx, event!.slug, payload);
        expect(PublicRegistrationResponseSchema.parse(response)).toMatchObject({
          language,
          accepted: true,
          entryCount: 1,
        });
        const [group] = await db
          .select()
          .from(registrationGroups)
          .where(eq(registrationGroups.eventId, event!.id));
        const [passenger] = await db
          .select()
          .from(entryPassengers)
          .where(eq(entryPassengers.eventId, event!.id));
        expect(group!.language).toBe(language);
        expect(passenger!.language).toBe(language);
        const evidence = await db
          .select()
          .from(consentEvidence)
          .where(eq(consentEvidence.eventId, event!.id));
        expect(evidence).toHaveLength(1);
        expect(evidence[0]).toMatchObject({
          language,
          textSnapshot: term.text,
          textHash: term.hash,
        });
        const mails = await db
          .select()
          .from(emailOutbox)
          .where(eq(emailOutbox.organizationId, org!.id));
        expect(mails.length).toBeGreaterThan(1);
        expect(mails.every((mail) => mail.locale === language)).toBe(true);
        await db
          .update(events)
          .set({ languages: [other], status: 'closed' })
          .where(eq(events.id, event!.id));
        expect(await service.submit(ctx, event!.slug, payload)).toEqual(
          response,
        );
        // Stored pre-locale replies replay unchanged, not retroactively defaulted.
        const legacyResponse = { ...response };
        delete legacyResponse.language;
        await db
          .update(publicEntrySubmissions)
          .set({ response: legacyResponse })
          .where(eq(publicEntrySubmissions.submissionId, payload.submissionId));
        expect(await service.submit(ctx, event!.slug, payload)).toEqual(
          legacyResponse,
        );
      } finally {
        await pool.end();
      }
    },
  );
});
