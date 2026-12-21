import { describe, expect, it, vi } from 'vitest';
import { hash, verify } from '@node-rs/argon2';
import { createStaffPasswordCrypto } from './staff-password-crypto.js';

vi.mock('@node-rs/argon2', () => ({
  Algorithm: { Argon2id: 2 },
  Version: { V0x13: 1 },
  hash: vi.fn(async () => 'random-dummy-hash'),
  verify: vi.fn(async () => true),
}));
const crypto = createStaffPasswordCrypto();
const encoded = (params: string) =>
  '$argon2id$v=19$' +
  params +
  '$' +
  Buffer.alloc(16).toString('base64').replace(/=+$/, '') +
  '$' +
  Buffer.alloc(32).toString('base64').replace(/=+$/, '');
describe('bounded PHC admission before native password verification', () => {
  it('keeps unknown, absent, malformed and excessive-cost hashes on the same dummy path', async () => {
    for (const stored of [
      null,
      'not a hash',
      encoded('m=262145,t=3,p=4'),
      encoded('m=65536,t=11,p=4'),
      encoded('m=65536,t=3,p=9'),
      encoded('m=8,t=3,p=4'),
    ]) {
      vi.mocked(verify).mockClear();
      expect(await crypto.verify(stored, 'secret')).toBe(false);
      expect(verify).toHaveBeenCalledExactlyOnceWith(
        'random-dummy-hash',
        'secret',
      );
    }
    expect(hash).toHaveBeenCalledTimes(1);
  });
  it('admits supported older costs and exact safe upper boundaries', async () => {
    for (const stored of [
      encoded('m=65536,t=4,p=4'),
      encoded('m=262144,t=10,p=8'),
    ]) {
      vi.mocked(verify).mockClear();
      expect(await crypto.verify(stored, 'secret')).toBe(true);
      expect(verify).toHaveBeenCalledExactlyOnceWith(stored, 'secret');
      expect(crypto.needsRehash(stored)).toBe(true);
    }
  });
});
