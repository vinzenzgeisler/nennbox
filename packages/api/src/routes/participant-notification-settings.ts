import { ParticipantNotificationSettingsSchema } from '@nennbox/contracts';
import type { ApiRoutesContext } from './context.js';

export function registerParticipantNotificationSettingsRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  const path = '/admin/organization/participant-notification-settings';
  app.get(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    return c.json(
      await deps.participantNotificationSettings.get(guard.context),
    );
  });
  app.patch(path, async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = ParticipantNotificationSettingsSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success)
      return c.json(
        { error: 'Invalid request', details: parsed.error.issues },
        400,
      );
    return c.json(
      await deps.participantNotificationSettings.update(
        guard.context,
        parsed.data,
      ),
    );
  });
}
