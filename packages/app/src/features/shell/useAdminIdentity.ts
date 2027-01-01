import { sessionPermissions } from './SessionPermissions.js';
import { TeamRoleSchema, teamRoles } from '@nennbox/contracts';
import { useEffect, useState } from 'react';
import { adminFetch, getAdminIdentity, type AuthIdentity } from '../../auth.js';

export type ShellIdentity = AuthIdentity & {
  organization?: string;
  permissions?: readonly string[];
  canManageModules?: boolean;
  /** Limited to selected events: club-wide areas are not offered. */
  eventScoped?: boolean;
  /** Administrator of the whole club (may create events and change club settings). */
  clubAdmin?: boolean;
};

/**
 * The signed-in person for the sidebar card: the role from the session and,
 * once known, the organization (e.g. the club) that the app design shows
 * under the name. A failed request keeps the role.
 */
export function useAdminIdentity(): ShellIdentity | null {
  const [identity, setIdentity] = useState<ShellIdentity | null>(
    getAdminIdentity(),
  );
  useEffect(() => {
    let active = true;
    const updateProfile = () =>
      setIdentity((current) => {
        const updated = getAdminIdentity();
        return current && updated
          ? { ...current, name: updated.name }
          : current;
      });
    window.addEventListener('nennbox:profile-updated', updateProfile);
    void adminFetch('/admin/session', { cache: 'no-store' })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<{
              role: string;
              permissions?: string[];
              eventIds?: string[];
            }>)
          : null,
      )
      .then(async (session) => {
        if (active && session)
          setIdentity((current) => ({
            ...(current ?? { name: 'Angemeldet' }),
            role: TeamRoleSchema.safeParse(session.role).success
              ? teamRoles[session.role as keyof typeof teamRoles].label
              : 'Nur lesen',
            permissions: sessionPermissions(session),
            canManageModules: session.role === 'admin' && !session.eventIds,
            eventScoped: session.eventIds !== undefined,
            clubAdmin: session.role === 'admin' && !session.eventIds,
          }));
        // A selected-event grant never authorizes the club profile endpoint.
        if (!active || !session || session.eventIds !== undefined) return;
        const response = await adminFetch('/admin/organization', {
          cache: 'no-store',
        });
        const organization = response.ok
          ? ((await response.json()) as { name?: unknown })
          : null;
        const name = organization?.name;
        if (active && typeof name === 'string' && name.trim())
          setIdentity((current) =>
            current ? { ...current, organization: name } : null,
          );
      })
      .catch(() => undefined);
    return () => {
      active = false;
      window.removeEventListener('nennbox:profile-updated', updateProfile);
    };
  }, []);
  return identity;
}
