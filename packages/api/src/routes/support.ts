import { SupportRequestSchema } from '@nennbox/contracts';
import type { ApiRoutesContext } from './context.js';

export function registerSupportRoutes({
  app,
  deps,
  requireMember,
  originGuard,
}: ApiRoutesContext): void {
  app.get('/admin/support/config', async (c) => {
    c.header('Cache-Control', 'no-store');
    const access = await requireMember(c.req.raw, 'organization:read');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    return c.json({
      enabled:
        deps.config.deploymentMode === 'cloud' &&
        ((await deps.support?.enabled(access.context)) ?? false),
    });
  });
  app.post('/admin/support/requests', async (c) => {
    c.header('Cache-Control', 'no-store');
    const access = await requireMember(c.req.raw, 'organization:read');
    if (!access.ok) return c.json({ error: access.error }, access.status);
    if (deps.config.deploymentMode !== 'cloud')
      return c.json({ error: 'Support unavailable' }, 503);
    if (!(await originGuard.sameOrigin(c)))
      return c.json({ error: 'Forbidden' }, 403);
    const input = SupportRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!input.success) return c.json({ error: 'Invalid request' }, 400);
    if (!deps.support || !(await deps.support.enabled(access.context)))
      return c.json({ error: 'Support unavailable' }, 503);
    const status = await deps.support.send(access.context, input.data);
    if (status === 202) return c.json({ accepted: true }, 202);
    if (status === 429) c.header('Retry-After', '60');
    return c.json(
      {
        error:
          status === 429
            ? 'Too many requests'
            : status === 403
              ? 'Forbidden'
              : 'Support unavailable',
      },
      status,
    );
  });
}
