import type { ApiRoutesContext } from './context.js';
import type { ObjectStorageProvider } from '@nennbox/core';
import type { PublicRegistrationService } from '../services.js';
import { z } from 'zod';
import { RegistrationFormConfigPatchSchema } from '@nennbox/contracts';
import { validateRegistrationImage } from '../registration-assets.js';

/** Registration-form images; registered only with object storage. */
export function registerRegistrationAssetRoutes(
  { app, deps, requireMember }: ApiRoutesContext,
  storage: ObjectStorageProvider,
): void {
  for (const scope of ['organization', 'event'] as const) {
    const path =
      scope === 'organization'
        ? '/admin/organization/registration-assets'
        : '/admin/events/:eventId/registration-assets';
    app.post(path, async (c) => {
      const guard = await requireMember(
        c.req.raw,
        scope === 'organization' ? 'organization:update' : 'event:write',
      );
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const context = guard.context;
      // Storage has tenant ownership only; event provenance is not established.
      if (context.eventIds !== undefined)
        return c.json({ error: 'Not found' }, 404);
      if (scope === 'event') {
        const eventId = c.req.param('eventId');
        if (
          !z.string().uuid().safeParse(eventId).success ||
          (await deps.registrationFormConfigs.getEvent(context, eventId!)) ===
            null
        )
          return c.json({ error: 'Not found' }, 404);
      }
      const form = await c.req.formData().catch(() => null);
      const kind = form?.get('kind');
      const file = form?.get('file');
      if (
        !form ||
        !['logoLight', 'logoDark', 'headerImage', 'icon'].includes(
          String(kind),
        ) ||
        !(file instanceof File)
      )
        return c.json({ error: 'Invalid image' }, 400);
      const maxBytes = kind === 'headerImage' ? 6_000_000 : 1_000_000;
      if (file.size === 0 || file.size > maxBytes)
        return c.json({ error: 'Invalid image size' }, 413);
      try {
        const checked = validateRegistrationImage(
          String(kind),
          new Uint8Array(await file.arrayBuffer()),
          file.type,
        );
        const stored = await storage.put({
          organizationId: context.organizationId,
          body: checked.body,
          contentType: checked.contentType,
        });
        return c.json(
          {
            objectId: stored.objectId,
            contentType: stored.contentType,
            size: stored.size,
          },
          201,
        );
      } catch {
        return c.json({ error: 'Unsupported or unsafe image' }, 400);
      }
    });
  }
}

/** Public delivery of the images that an event's registration form references. */
export function registerPublicAssetRoute(
  { app, resolvePublicContext }: ApiRoutesContext,
  storage: ObjectStorageProvider,
  service: PublicRegistrationService,
): void {
  app.get(
    '/public/organizations/:organizationId/events/:slug/registration-assets/:objectId',
    async (c) => {
      const context = await resolvePublicContext(c.req.raw);
      const organizationParam = c.req.param('organizationId');
      if (!context || organizationParam !== context.organizationId)
        return c.json({ error: 'Not found' }, 404);
      try {
        const form = await service.getForm(context, c.req.param('slug'));
        if (!form) return c.json({ error: 'Not found' }, 404);
        const formRecord = form as Record<string, unknown>;
        const formConfig = RegistrationFormConfigPatchSchema.parse(
          formRecord.registrationFormConfig ?? {},
        );
        const branding = formConfig.branding;
        const allowedObjectIds = new Set(
          [
            branding?.logoLightObjectId,
            branding?.logoDarkObjectId,
            branding?.iconObjectId,
            branding?.headerImageObjectId,
          ].filter((objectId): objectId is string => Boolean(objectId)),
        );
        const objectId = c.req.param('objectId');
        if (!allowedObjectIds.has(objectId))
          return c.json({ error: 'Not found' }, 404);
        const object = await storage.get(context.organizationId, objectId);
        if (
          !object ||
          !['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(
            object.ref.contentType,
          )
        )
          return c.json({ error: 'Not found' }, 404);
        c.header('Content-Type', object.ref.contentType);
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('Content-Security-Policy', "default-src 'none'; sandbox");
        c.header('Cache-Control', 'public, max-age=86400, immutable');
        return new Response(Buffer.from(object.body), {
          headers: c.res.headers,
        });
      } catch {
        return c.json({ error: 'Not found' }, 404);
      }
    },
  );
}
