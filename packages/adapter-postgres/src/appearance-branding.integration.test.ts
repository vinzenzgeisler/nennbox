import { describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import {
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  RegistrationFormConfigSchema,
  RegistrationFormConfigPatchSchema,
} from '@nennbox/contracts';
import { createDatabase, migrate } from './database-service.js';
import { createRegistrationFormConfigRepository } from './registration-settings.js';
import { events, organizations } from './schema/organization.js';
import { registrationFormConfigAudit } from './schema/forms.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('appearance branding persistence', () => {
  it('persists club and event icons with audit, inheritance and tenant isolation', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const ids: string[] = [];
    try {
      for (let i = 0; i < 2; i++) {
        const [row] = await db
          .insert(organizations)
          .values({
            slug: 'appearance-' + crypto.randomUUID(),
            name: 'Appearance test',
            locale: 'de',
            timezone: 'Europe/Berlin',
          })
          .returning();
        ids.push(row!.id);
      }
      const [own, foreign] = await db
        .insert(events)
        .values(
          ids.map((id) => ({
            organizationId: id,
            slug: 'appearance',
            name: 'Appearance',
            startsOn: '2030-01-01',
            endsOn: '2030-01-02',
          })),
        )
        .returning();
      const context = createRequestContext({
        deploymentMode: 'community',
        organizationId: organizationId(ids[0]!),
        permissions: new Set(['organization:update', 'event:write']),
        capabilities: new Set(),
        correlationId: 'appearance',
      });
      const repo = createRegistrationFormConfigRepository(db);
      const clubIcon = crypto.randomUUID();
      const eventIcon = crypto.randomUUID();
      const config = {
        ...defaultRegistrationFormConfig,
        branding: {
          ...defaultRegistrationFormConfig.branding,
          iconObjectId: clubIcon,
        },
      };
      await repo.updateOrganization(context, config, 'appearance-admin');
      const club = RegistrationFormConfigSchema.parse(
        await repo.getOrganization(context),
      );
      expect(club.branding.iconObjectId).toBe(clubIcon);
      expect(
        mergeRegistrationFormConfig(
          club,
          RegistrationFormConfigPatchSchema.parse(
            await repo.getEvent(context, own!.id),
          ),
        ).branding.iconObjectId,
      ).toBe(clubIcon);
      const patch = {
        branding: { ...config.branding, iconObjectId: eventIcon },
      };
      await repo.updateEvent(context, own!.id, patch, 'appearance-admin');
      expect(
        RegistrationFormConfigPatchSchema.parse(
          await repo.getEvent(context, own!.id),
        ).branding?.iconObjectId,
      ).toBe(eventIcon);
      expect(await repo.getEvent(context, foreign!.id)).toBeNull();
      expect(
        await repo.updateEvent(context, foreign!.id, patch, 'appearance-admin'),
      ).toBeNull();
      await repo.updateEvent(context, own!.id, {}, 'appearance-admin');
      expect(
        mergeRegistrationFormConfig(
          club,
          RegistrationFormConfigPatchSchema.parse(
            await repo.getEvent(context, own!.id),
          ),
        ).branding.iconObjectId,
      ).toBe(clubIcon);
      const audit = await db
        .select()
        .from(registrationFormConfigAudit)
        .where(eq(registrationFormConfigAudit.organizationId, ids[0]!));
      expect(audit).toHaveLength(3);
      expect(audit.every((row) => row.actor === 'appearance-admin')).toBe(true);
    } finally {
      if (ids.length) {
        await db.delete(events).where(inArray(events.organizationId, ids));
        await db.delete(organizations).where(inArray(organizations.id, ids));
      }
      await pool.end();
    }
  });
});
