import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { runMigrations } from 'graphile-worker';
import {
  createRequestContext,
  organizationId,
  legalTemplateVersion,
  staticCanonicalOrigin,
} from '@nennbox/core';
import {
  createDatabase,
  migrate,
  createLegalTextRepository,
  createPublicRegistrationService,
  createPrintDocumentRepository,
  organizations,
  events,
  eventClasses,
  consentEvidence,
} from '@nennbox/adapter-postgres';
import { registerLegalTextRoutes } from './routes/legal-texts.js';
import { createMemberGuard } from './routes/guard.js';
import type { ApiRoutesContext } from './routes/context.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'legal-text HTTP and registration PostgreSQL integration',
  () => {
    it('isolates tenants, appends immutable exact texts, validates adoption and preserves registration evidence', async () => {
      await migrate(url!);
      await runMigrations({ connectionString: url! });
      const { db, pool } = await createDatabase(url!);
      try {
        const orgs = await db
          .insert(organizations)
          .values(
            ['a', 'b'].map((label) => ({
              slug: `legal-${label}-${crypto.randomUUID()}`,
              name: `Club ${label}`,
              timezone: 'UTC',
              locale: 'de',
            })),
          )
          .returning();
        const a = orgs[0]!;
        const b = orgs[1]!;
        const ctx = (id: string, write = true) =>
          createRequestContext({
            deploymentMode: 'cloud',
            organizationId: organizationId(id),
            permissions: new Set(
              write
                ? ['organization:read', 'organization:update']
                : ['organization:read'],
            ),
            capabilities: new Set(),
            correlationId: 'legal-test',
          });
        const repo = createLegalTextRepository(db, {
          smtpProvider: 'mail.example',
          hostingOperator: 'Operator',
        });
        const app = new Hono();
        const resolve = async (request: Request) =>
          ctx(
            new URL(request.url).hostname === 'b.test' ? b.id : a.id,
            request.headers.get('x-read-only') !== 'yes',
          );
        registerLegalTextRoutes({
          app,
          deps: { legalTexts: repo },
          requireMember: createMemberGuard(resolve),
          resolvePublicContext: resolve,
        } as ApiRoutesContext);
        const adopt = (
          kind: string,
          text: string,
          templateVersion = legalTemplateVersion,
          headers = {},
        ) =>
          app.request(`https://a.test/admin/legal-texts/${kind}`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json', ...headers },
            body: JSON.stringify({ text, templateVersion }),
          });
        expect(
          (
            await adopt('privacy', 'Rejected', legalTemplateVersion, {
              'x-read-only': 'yes',
            })
          ).status,
        ).toBe(403);
        for (const [kind, text, version] of [
          ['unknown', 'text', legalTemplateVersion],
          ['privacy', '{{name}}', legalTemplateVersion],
          ['privacy', '{verein}', legalTemplateVersion],
          ['privacy', 'text', 'unknown'],
          ['privacy', '   ', legalTemplateVersion],
        ])
          expect((await adopt(kind!, text!, version!)).status).toBe(400);
        expect(
          (await app.request('https://a.test/public/legal-texts/privacy'))
            .status,
        ).toBe(404);
        const first = await adopt('privacy', '<script>literal text</script>');
        expect(first.status).toBe(201);
        const original = await first.json();
        const response = await app.request(
          'https://a.test/public/legal-texts/privacy',
        );
        expect(response.headers.get('content-type')).toContain(
          'application/json',
        );
        expect((await response.json()).text).toBe(original.text);
        expect(
          (
            await (
              await app.request('https://b.test/public/legal-texts/privacy')
            ).json()
          ).text,
        ).not.toBe(original.text);
        const admin = await (
          await app.request('https://a.test/admin/legal-texts')
        ).json();
        expect(admin.documents).toHaveLength(7);
        expect(admin.context).toMatchObject({
          smtpProvider: 'mail.example',
          hostingOperator: 'Operator',
          participantRetentionMonths: 12,
        });
        await expect(
          db.execute(
            sql`UPDATE organization_legal_text SET text = 'changed' WHERE id = ${original.id}`,
          ),
        ).rejects.toThrow();
        await expect(
          db.execute(
            sql`DELETE FROM organization_legal_text WHERE id = ${original.id}`,
          ),
        ).rejects.toThrow();
        const eventText = 'Event-specific participation terms';
        const hash = createHash('sha256').update(eventText).digest('hex');
        const [event] = await db
          .insert(events)
          .values({
            organizationId: a.id,
            name: 'Race',
            slug: 'race',
            startsOn: '2030-01-01',
            endsOn: '2030-01-02',
            status: 'open',
            consentTerms: [
              {
                key: 'event-specific',
                version: '1',
                language: 'de',
                text: eventText,
                hash,
              },
            ],
          })
          .returning();
        const [klass] = await db
          .insert(eventClasses)
          .values({
            organizationId: a.id,
            eventId: event!.id,
            code: 'A',
            name: 'A',
            vehicleType: 'car',
          })
          .returning();
        expect(
          (
            await app.request(
              `https://b.test/admin/legal-texts?eventId=${event!.id}`,
            )
          ).status,
        ).toBe(404);
        for (const kind of ['terms', 'health', 'media'])
          expect((await adopt(kind, `${kind} wording`)).status).toBe(201);
        const service = createPublicRegistrationService(db, {
          canonicalOrigin: staticCanonicalOrigin('https://a.test'),
        });
        const form = await service.getForm(ctx(a.id), 'race');
        const terms = form!.consents.filter((term) => term.language === 'de');
        expect(terms.map((term) => term.key)).toEqual(
          expect.arrayContaining([
            'event-specific',
            'organization-privacy',
            'organization-terms',
            'health',
            'organization-media',
          ]),
        );
        expect(
          terms.find((term) => term.key === 'organization-media')?.required,
        ).toBe(false);
        const payload = {
          submissionId: crypto.randomUUID(),
          formVersion: '1.0' as const,
          eventSlug: 'race',
          language: 'de' as const,
          person: {
            firstName: 'Legal',
            lastName: 'Driver',
            dateOfBirth: '1990-01-01',
            email: 'legal@example.test',
          },
          entries: [
            {
              classId: klass!.id,
              vehicle: {
                make: 'Test',
                model: 'Car',
                year: 2000,
                registration: null,
              },
            },
          ],
          consents: terms
            .filter((term) => term.required !== false)
            .map((term) => ({
              key: term.key,
              version: term.version,
              hash: term.hash,
              accepted: true as const,
            })),
        };
        await expect(
          service.submit(ctx(a.id), 'race', { ...payload, consents: [] }),
        ).rejects.toMatchObject({ reason: 'terms-required' });
        expect(
          (await service.submit(ctx(a.id), 'race', payload)).accepted,
        ).toBe(true);
        const evidence = await db
          .select()
          .from(consentEvidence)
          .where(eq(consentEvidence.organizationId, a.id));
        expect(evidence).toHaveLength(3);
        expect(
          evidence.find((row) => row.textKey === 'organization-privacy'),
        ).toMatchObject({
          textSnapshot: original.text,
          textHash: createHash('sha256').update(original.text).digest('hex'),
          requiredSnapshot: true,
        });
        const second = await (
          await adopt('privacy', 'New exact wording')
        ).json();
        expect(second.id).not.toBe(original.id);
        expect(
          (await repo.list(ctx(a.id)))!.documents.find(
            (document) => document.kind === 'privacy',
          )!.adopted!.id,
        ).toBe(second.id);
        const stored = await db
          .select()
          .from(consentEvidence)
          .where(
            and(
              eq(consentEvidence.organizationId, a.id),
              eq(consentEvidence.textKey, 'organization-privacy'),
            ),
          );
        expect(stored[0]!.textSnapshot).toBe(original.text);
        await expect(
          service.submit(ctx(a.id), 'race', {
            ...payload,
            submissionId: crypto.randomUUID(),
          }),
        ).rejects.toMatchObject({ reason: 'terms-mismatch' });
        await adopt('waiver', 'Custom print waiver');
        expect(
          (await createPrintDocumentRepository(db).getSettings(
            ctx(a.id),
            event!.id,
          ))!.waiverText,
        ).toBe('Custom print waiver');
      } finally {
        await pool.end();
      }
    }, 60_000);
  },
);
