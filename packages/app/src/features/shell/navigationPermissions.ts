import type { View } from './navigationRegistry.js';

export function canOpenShellView(
  id: View,
  permissions: readonly string[],
  canManageModules: boolean,
) {
  const canWrite = permissions.includes('entry:write');
  return id === 'tickets'
    ? permissions.includes('ticket:read')
    : ['account', 'setup', 'workflow'].includes(id)
      ? permissions.includes('role:admin')
      : id === 'payments'
        ? canWrite || permissions.includes('payment:write')
        : id === 'messages'
          ? canWrite
          : id === 'modules'
            ? canManageModules
            : true;
}
