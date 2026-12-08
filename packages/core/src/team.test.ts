import { describe, expect, it } from 'vitest';
import { permissionsForRole, membershipRoles } from './providers.js';
const read = [
  'organization:read',
  'event:read',
  'entry:read',
  'payment:read',
  'timing:read',
];
const writes = {
  admin: [
    'ticket:read',
    'ticket:write',
    'organization:update',
    'event:write',
    'class:write',
    'entry:write',
    'entry:print',
    'entry:inspect',
    'payment:write',
    'payment:refund',
    'timing:record',
    'timing:correct',
    'timing:publish',
  ],
  office: [
    'entry:write',
    'entry:inspect',
    'entry:print',
    'ticket:read',
    'ticket:write',
  ],
  cashier: ['payment:write', 'payment:refund'],
  scrutineer: ['entry:inspect'],
  viewer: [],
};
describe('canonical team roles', () => {
  it.each(membershipRoles)(
    '%s grants exactly the documented permissions',
    (role) => {
      expect([...permissionsForRole(role)].sort()).toEqual(
        [...read, ...writes[role], 'role:' + role].sort(),
      );
    },
  );
  it('returns independent sets so callers cannot change another request', () => {
    (permissionsForRole('viewer') as Set<string>).add('role:admin');
    expect(permissionsForRole('viewer').has('role:admin')).toBe(false);
  });
});
