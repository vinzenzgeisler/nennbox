import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import {
  createMembershipRepository,
  createRegistrationFormConfigRepository,
} from '@nennbox/adapter-postgres';
import { inviteScopeFixtures } from '../../adapter-postgres/src/invite-event-scope-test-support.js';
import { resolveAccessEvent } from '../../adapter-postgres/src/event-access.js';
import { createMessageTemplateRepository } from '../../adapter-postgres/src/messaging-templates.js';
import { registrationFormConfigAudit } from '../../adapter-postgres/src/schema/forms.js';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
const json = (body: unknown, method = 'PUT') => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
describe.skipIf(!url)(
  'persisted event settings and template boundaries',
  () => {
    const fixtures = inviteScopeFixtures();
    async function setup() {
      const f = await fixtures.seed();
      const own = f.events[0]!.id,
        other = f.events[1]!.id;
      const invitation = await fixtures.invite(f, [own]);
      await fixtures.redeem(f, invitation);
      const memberships = createMembershipRepository(fixtures.connection.db);
      const grant = await memberships.resolveEventGrant!(
        invitation.identity,
        f.ctx.organizationId,
      );
      expect(grant?.eventIds).toEqual([own]);
      const ctx = { ...f.ctx, subject: invitation.identity, ...grant! };
      const configs = createRegistrationFormConfigRepository(
        fixtures.connection.db,
      );
      const templates = createMessageTemplateRepository(fixtures.connection.db);
      const app = createApp(
        testDeps({
          config: { deploymentMode: 'community', organizationId: f.org },
          contextResolvers: {
            public: async () => ctx,
            member: async () => ctx,
          },
          memberships,
          organizations: {
            getById: async () => null,
            update: async () => null,
          },
          registrationFormConfigs: configs,
          messages: templates,
          events: {
            listByOrganization: async () => [],
            getById: async () => null,
            resolveAccessEvent: (context, resource) =>
              resolveAccessEvent(fixtures.connection.db, context, resource),
          },
          paymentsArea: {
            previewMethodChange: async () => ({
              needsConfirmation: false,
              removed: [],
              accountChanged: false,
              impact: { openInvoices: 0, participants: 0, pendingCheckouts: 0 },
              eventIds: [own],
            }),
          },
        }),
      );
      return { f, own, other, ctx, configs, templates, app };
    }
    it('projects inheritance and persists only the assigned event with an audit before/after record', async () => {
      const { f, own, other, configs, app } = await setup();
      const inherited = { ...defaults, welcomeText: 'Club welcome' };
      await configs.updateOrganization(f.ctx, inherited, 'club-admin');
      await configs.updateEvent(
        f.ctx,
        other,
        { welcomeText: 'Other event' },
        'club-admin',
      );
      const session = await (await app.request('/admin/session')).json();
      expect(session.eventIds).toEqual([own]);
      expect(session.permissions).toContain('event:write');
      expect(session.permissions).not.toContain('organization:update');
      const path = '/admin/events/' + own + '/registration-form-config';
      const before = await app.request(path);
      expect(before.status).toBe(200);
      expect(await before.json()).toMatchObject({
        config: {},
        inheritedConfig: inherited,
        effectiveConfig: inherited,
      });
      const patch = {
        fields: { phone: { state: 'required' } },
        changeRights: { phone: 'locked' },
        branding: { primaryColor: '#123456' },
      };
      expect((await app.request(path, json(patch))).status).toBe(200);
      expect(await configs.getEvent(f.ctx, own)).toEqual(patch);
      expect(await configs.getEvent(f.ctx, other)).toEqual({
        welcomeText: 'Other event',
      });
      expect(await configs.getOrganization(f.ctx)).toEqual(inherited);
      const effective = await (await app.request(path)).json();
      expect(effective.effectiveConfig.branding.primaryColor).toBe('#123456');
      expect(effective.effectiveConfig.welcomeText).toBe('Club welcome');
      const rows = await fixtures.connection.db
        .select()
        .from(registrationFormConfigAudit)
        .where(eq(registrationFormConfigAudit.eventId, own));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        organizationId: f.org,
        eventId: own,
        beforeConfig: null,
        afterConfig: patch,
      });
      expect(rows[0]!.actor).toContain('scope-test|');
      expect(
        (
          await app.request(
            '/admin/events/' + other + '/registration-form-config',
            json({}),
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await app.request(
            '/admin/organization/registration-form-config',
            json(inherited),
          )
        ).status,
      ).toBe(404);
      expect((await app.request(path, json({}))).status).toBe(200);
      expect((await (await app.request(path)).json()).effectiveConfig).toEqual(
        inherited,
      );
      expect(await configs.getEvent(f.ctx, other)).toEqual({
        welcomeText: 'Other event',
      });
      expect(await configs.getOrganization(f.ctx)).toEqual(inherited);
    });
    it('keeps foreign event and organization template IDs unchanged while editing own event templates', async () => {
      const { f, own, other, templates, app } = await setup();
      const data = { name: 'Template', subject: 'Hello', text: 'Original' };
      const club = await templates.saveTemplate(f.ctx, {
        ...data,
        eventId: null,
      });
      const foreign = await templates.saveTemplate(f.ctx, {
        ...data,
        eventId: other,
      });
      const local = await templates.saveTemplate(f.ctx, {
        ...data,
        eventId: own,
      });
      const path = '/admin/events/' + own + '/messages/templates';
      for (const id of [club!.id, foreign!.id])
        expect(
          (
            await app.request(
              path,
              json({ ...data, id, eventId: own, text: 'Blocked' }, 'POST'),
            )
          ).status,
        ).toBe(404);
      expect(
        (
          await app.request(
            path,
            json(
              { ...data, id: local!.id, eventId: own, text: 'Own update' },
              'POST',
            ),
          )
        ).status,
      ).toBe(200);
      const rows = await templates.listTemplates(f.ctx, other);
      expect(rows!.find((row) => row.id === club!.id)?.textBody).toBe(
        'Original',
      );
      expect(rows!.find((row) => row.id === foreign!.id)?.textBody).toBe(
        'Original',
      );
      expect(
        (await templates.listTemplates(f.ctx, own))!.find(
          (row) => row.id === local!.id,
        )?.textBody,
      ).toBe('Own update');
      expect(
        (
          await app.request(
            '/admin/organization/participant-notification-settings',
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await app.request('/admin/events/' + own + '/registration-assets', {
            method: 'POST',
          })
        ).status,
      ).toBe(404);
    });
  },
);
