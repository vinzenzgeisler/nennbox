import { describe, expect, it, vi } from 'vitest';
import { organizationId, type MembershipScope } from '@nennbox/core';
import type { Database } from './database.js';
import { createMembershipRepository } from './memberships.js';

describe('reserved membership scopes', () => {
  it.each<MembershipScope>([
    { kind: 'event', eventId: 'event-a' },
    { kind: 'class', eventId: 'event-a', classId: 'class-a' },
  ])(
    'never widens a reserved $kind scope to organization permissions',
    async (scope) => {
      const transaction = vi.fn();
      const repository = createMembershipRepository({
        transaction,
      } as unknown as Database);
      const permissions = await repository.resolvePermissions(
        { issuer: 'nennbox', subject: 'account-a' },
        organizationId('organization-a'),
        { issuer: 'nennbox', subject: 'account-a' },
        scope,
      );
      expect([...permissions]).toEqual([]);
      // In particular, a scoped request cannot invoke first-admin bootstrap.
      expect(transaction).not.toHaveBeenCalled();
    },
  );
});
