import { isValidStaffSessionPolicy } from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

export function registerStaffSessionSettingsRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  const settings = deps.staffEmailCode?.sessionSettings;
  if (!settings) return;
  const path = '/admin/organization/staff-session-policy';
  app.get(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'role:admin');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    return c.json(await settings.get());
  });
  app.patch(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'role:admin');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const policy: unknown = await c.req.json().catch(() => null);
    if (
      !isValidStaffSessionPolicy(policy) ||
      Object.keys(policy).some(
        (key) => !['idleTimeoutMs', 'absoluteTimeoutMs'].includes(key),
      )
    )
      return c.json({ error: 'Invalid request' }, 400);
    return c.json(
      await settings.update(policy, guard.context.subject?.subject ?? ''),
    );
  });
}
