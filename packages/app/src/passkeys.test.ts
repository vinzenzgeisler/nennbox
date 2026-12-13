import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  removePasskey,
  renamePasskey,
  revokeStaffSession,
  revokeOtherStaffSessions,
} from './passkeys.js';

afterEach(() => vi.unstubAllGlobals());
describe('security mutations', () => {
  it('accepts empty successful responses for rename, removal and session revocation', async () => {
    const request = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', request);
    await renamePasskey('key', 'Laptop');
    await removePasskey('key');
    await revokeStaffSession('session');
    await revokeOtherStaffSessions();
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('does not hide unsuccessful revocations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );
    await expect(revokeOtherStaffSessions()).rejects.toThrow(
      'passkey-request-failed:403',
    );
  });
});
