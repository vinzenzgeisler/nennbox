import { registerRegistrationPreviewRoutes } from './registration-preview.js';
import type {
  ApiRoutesContext,
  PublicRegistrationRouteDeps,
} from './context.js';
import { registerWorkflowRoutes } from './workflow.js';
import { guardMethodChange } from './payment-method-guard.js';

import { z } from 'zod';
import { RegistrationUnavailable } from '@nennbox/core';

import {
  RegistrationSettingsSchema,
  RegistrationFormConfigSchema,
  RegistrationFormConfigPatchSchema,
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  ResumeRegistrationRequestSchema,
} from '@nennbox/contracts';

export function registerRegistrationRoutes(context: ApiRoutesContext): void {
  const { app, deps, requireMember } = context;
  registerRegistrationPreviewRoutes(context);
  app.get('/admin/organization/registration-form-config', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const config = await deps.registrationFormConfigs.getOrganization(context);
    return c.json({
      config: config
        ? RegistrationFormConfigSchema.parse(config)
        : defaultRegistrationFormConfig,
    });
  });
  app.put('/admin/organization/registration-form-config', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = RegistrationFormConfigSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success)
      return c.json({ error: 'Invalid registration form configuration' }, 400);
    const actor = context.subject
      ? `${context.subject.issuer}|${context.subject.subject}`
      : 'unknown';
    const change = {
      kind: 'organization',
      config: parsed.data as unknown as Record<string, unknown>,
    } as const;
    const guarded = await guardMethodChange(
      deps.paymentsArea,
      context,
      c.req.raw,
      change,
    );
    if ('block' in guarded) return guarded.block;
    const saved = await deps.registrationFormConfigs.updateOrganization(
      context,
      parsed.data,
      actor,
    );
    if (guarded.confirmed)
      await deps.paymentsArea.confirmMethodChange(context, actor, change);
    return c.json({ config: saved });
  });
  app.get('/admin/events/:eventId/registration-form-config', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const eventId = c.req.param('eventId');
    if (!z.string().uuid().safeParse(eventId).success)
      return c.json({ error: 'Not found' }, 404);
    const config = await deps.registrationFormConfigs.getEvent(
      context,
      eventId,
    );
    if (config === null) return c.json({ error: 'Not found' }, 404);
    // Resolve inheritance only after the event lookup; this read grants no
    // access to the organization endpoint or authority to update its defaults.
    const organization =
      await deps.registrationFormConfigs.getOrganization(context);
    const inheritedConfig = organization
      ? RegistrationFormConfigSchema.parse(organization)
      : defaultRegistrationFormConfig;
    const patch = RegistrationFormConfigPatchSchema.parse(config);
    return c.json({
      config: patch,
      inheritedConfig,
      effectiveConfig: mergeRegistrationFormConfig(inheritedConfig, patch),
    });
  });
  app.put('/admin/events/:eventId/registration-form-config', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const eventId = c.req.param('eventId');
    if (!z.string().uuid().safeParse(eventId).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = RegistrationFormConfigPatchSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success)
      return c.json({ error: 'Invalid registration form configuration' }, 400);
    const actor = context.subject
      ? `${context.subject.issuer}|${context.subject.subject}`
      : 'unknown';
    const change = {
      kind: 'event',
      eventId,
      config: parsed.data as Record<string, unknown>,
    } as const;
    const guarded = await guardMethodChange(
      deps.paymentsArea,
      context,
      c.req.raw,
      change,
    );
    if ('block' in guarded) return guarded.block;
    const config = await deps.registrationFormConfigs.updateEvent(
      context,
      eventId,
      parsed.data as Record<string, unknown>,
      actor,
    );
    if (config !== null && guarded.confirmed)
      await deps.paymentsArea.confirmMethodChange(context, actor, change);
    return config === null
      ? c.json({ error: 'Not found' }, 404)
      : c.json({ config: RegistrationFormConfigPatchSchema.parse(config) });
  });
  registerWorkflowRoutes(context);

  app.get('/admin/organization/registration-settings', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    return c.json(
      RegistrationSettingsSchema.parse(
        await deps.registrationSettings.get(context),
      ),
    );
  });
  app.patch('/admin/organization/registration-settings', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = RegistrationSettingsSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    const actor = context.subject
      ? `${context.subject.issuer}|${context.subject.subject}`
      : 'unknown';
    return c.json(
      await deps.registrationSettings.update(context, parsed.data, actor),
    );
  });
}

/** Draft resumption and e-mail verification; registered with public registration. */
export function registerRegistrationResumeRoutes(
  { app, resolvePublicContext }: ApiRoutesContext,
  registration: PublicRegistrationRouteDeps,
): void {
  const { service, consumeRegistrationBudget, setRetryAfter } = registration;
  app.post('/public/registration/resume', async (c) => {
    const budget = await consumeRegistrationBudget(c, [
      { key: 'endpoint:registration-resume', limit: 20, windowMs: 60_000 },
    ]);
    if (budget.unavailable)
      return c.json({ error: 'Resume link unavailable' }, 503);
    if (!budget.allowed) {
      setRetryAfter(c, budget.retryAfterMs);
      return c.json({ error: 'Resume link unavailable' }, 429);
    }
    const context = await resolvePublicContext(c.req.raw);
    const parsed = ResumeRegistrationRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!context || !parsed.success)
      return c.json({ error: 'Resume link unavailable' }, 404);
    try {
      const result = await service.resumeDraft(context, parsed.data.token);
      return result
        ? c.json(result)
        : c.json({ error: 'Resume link unavailable' }, 404);
    } catch (error) {
      if (
        error instanceof RegistrationUnavailable &&
        error.reason === 'language-not-offered'
      )
        return c.json({ error: 'language_not_offered' }, 400);
      return c.json({ error: 'Resume link unavailable' }, 404);
    }
  });
  app.post('/public/registration/verify', async (c) => {
    const budget = await consumeRegistrationBudget(c, [
      { key: 'endpoint:registration-verify', limit: 30, windowMs: 60_000 },
    ]);
    if (budget.unavailable) return c.json({ verified: false }, 503);
    if (!budget.allowed) {
      setRetryAfter(c, budget.retryAfterMs);
      return c.json({ verified: false }, 429);
    }
    const body = await c.req.json().catch(() => null);
    const token = z.string().min(1).max(512).safeParse(body?.token);
    if (!token.success) return c.json({ verified: false }, 200);
    const context = await resolvePublicContext(c.req.raw);
    if (!context) return c.json({ verified: false }, 200);
    const verified = await service
      .verify(context, token.data)
      .catch(() => false);
    return c.json({ verified }, 200);
  });
}
