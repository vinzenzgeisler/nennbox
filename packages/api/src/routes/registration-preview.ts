import {
  RegistrationFormConfigPatchSchema,
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  standardRegistrationForm,
} from '@nennbox/contracts';
import type { ApiRoutesContext } from './context.js';

/** Read-only admin projection. No participant, submission, mail or payment services. */
export function registerRegistrationPreviewRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  const path = '/admin/events/by-slug/:slug/registration-preview';
  app.get(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'event:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    c.header('Cache-Control', 'private, no-store');
    const result = await deps.registrationPreview?.getPreviewForm?.(
      guard.context,
      c.req.param('slug')!,
    );
    if (!result) return c.json({ error: 'Not found' }, 404);
    return c.json({
      ...(result as object),
      form: standardRegistrationForm,
      onlinePaymentAvailable: false,
      bankTransferAvailable: false,
      registrationFormConfig: mergeRegistrationFormConfig(
        defaultRegistrationFormConfig,
        RegistrationFormConfigPatchSchema.parse(
          (result as Record<string, unknown>).registrationFormConfig ?? {},
        ),
      ),
    });
  });
  app.get(path + '/assets/:objectId', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    c.header('Cache-Control', 'private, no-store');
    const form = await deps.registrationPreview?.getPreviewForm?.(
      guard.context,
      c.req.param('slug')!,
    );
    if (!form || !deps.objectStorage)
      return c.json({ error: 'Not found' }, 404);
    const config = RegistrationFormConfigPatchSchema.parse(
      (form as Record<string, unknown>).registrationFormConfig ?? {},
    );
    const branding = config.branding;
    const allowed = [
      branding?.logoLightObjectId,
      branding?.logoDarkObjectId,
      branding?.headerImageObjectId,
      branding?.iconObjectId,
    ];
    const id = c.req.param('objectId')!;
    if (!allowed.includes(id)) return c.json({ error: 'Not found' }, 404);
    const object = await deps.objectStorage.get(
      guard.context.organizationId,
      id,
    );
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
    return new Response(Buffer.from(object.body), { headers: c.res.headers });
  });
}
