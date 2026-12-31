import { z } from 'zod';

export const teamRoles = {
  admin: {
    label: 'Administrator',
    description: 'Verwaltet alles, auch Team, Einstellungen und Zahlungen.',
    permissions: [
      'ticket:read',
      'ticket:write',
      'organization:update',
      'event:write',
      'class:write',
      'entry:write',
      'entry:inspect',
      'entry:print',
      'payment:write',
      'payment:refund',
      'timing:record',
      'timing:correct',
      'timing:publish',
    ],
  },
  office: {
    label: 'Nennbüro',
    description:
      'Bearbeitet Nennungen, lässt zu, prüft Unterlagen und Abnahme und schreibt Nachrichten – ohne Zahlungen und Einstellungen.',
    permissions: [
      'entry:write',
      'entry:inspect',
      'entry:print',
      'ticket:read',
      'ticket:write',
    ],
  },
  cashier: {
    label: 'Kasse',
    description:
      'Bucht Zahlungen, versendet Erinnerungen und führt Erstattungen aus. Sieht Zahler und Nennungen der Gruppe, aber keine Gesundheits- oder Personendetails.',
    permissions: ['payment:write', 'payment:refund'],
  },
  scrutineer: {
    label: 'Abnahme vor Ort',
    description:
      'Bearbeitet technische Abnahme und Haftverzicht; kann Nennungen lesen, aber nicht zulassen.',
    permissions: ['entry:inspect'],
  },
  viewer: {
    label: 'Nur lesen',
    description:
      'Kann alles ansehen, aber nichts ändern, und hat keinen Zugriff auf Einstellungen.',
    permissions: [],
  },
} as const;
export const TeamRoleSchema = z.enum([
  'admin',
  'office',
  'cashier',
  'scrutineer',
  'viewer',
]);
export type TeamRole = z.infer<typeof TeamRoleSchema>;
const TeamScope = {
  scopeKind: z.enum(['organization', 'event']).default('organization'),
  /** Names of the events a restricted grant covers; empty for the whole club. */
  events: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
};
export const TeamResponse = z.object({
  members: z.array(
    z.object({
      id: z.string(),
      email: z.string().nullable(),
      displayName: z.string().nullable(),
      role: TeamRoleSchema,
      status: z.enum(['active', 'disabled']),
      lastSignedInAt: z.string().nullable(),
      ...TeamScope,
    }),
  ),
  invitations: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      role: TeamRoleSchema,
      expiresAt: z.string(),
      revokedAt: z.string().nullable(),
      redeemedAt: z.string().nullable(),
      ...TeamScope,
    }),
  ),
  history: z.array(
    z.object({
      id: z.string(),
      actorIssuer: z.string(),
      actorSubject: z.string(),
      actorName: z.string().nullable().optional(),
      action: z.string(),
      targetId: z.string(),
      details: z.record(z.string(), z.unknown()),
      createdAt: z.string(),
    }),
  ),
});
export type Team = z.infer<typeof TeamResponse>;
