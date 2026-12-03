import { describe, expect, it } from 'vitest';
import { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';

const key = 'a'.repeat(64);
const email = 'staff@example.test';
describe('staff email-code standard-library cryptographic adapter', () => {
  it.each(['', 'fallback', 'a'.repeat(63), 'z'.repeat(64)])(
    'rejects invalid key %j without a fallback',
    (secret) => {
      expect(() => createStaffEmailCodeCrypto(secret)).toThrow(
        'not configured',
      );
    },
  );

  it('creates six decimal digits, keyed proof, random ID and encrypted mail envelope', () => {
    const crypto = createStaffEmailCodeCrypto(key);
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const issued = crypto.issue(email);
      const code = crypto.openDelivery(email, issued.id, issued.sealedCode);
      expect(code).toMatch(/^[0-9]{6}$/);
      expect(issued.id).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(issued.codeHash).toMatch(/^[a-f0-9]{64}$/);
      expect(
        crypto.matches(issued.codeHash, crypto.digest(email, issued.id, code)),
      ).toBe(true);
      expect(
        crypto.matches(
          issued.codeHash,
          crypto.digest('other@example.test', issued.id, code),
        ),
      ).toBe(false);
      expect(
        crypto.matches(
          issued.codeHash,
          crypto.digest(email, 'other-challenge', code),
        ),
      ).toBe(false);
      expect(
        crypto.matches(
          issued.codeHash,
          crypto.digest(email, issued.id, 'not-a-code'),
        ),
      ).toBe(false);
      ids.add(issued.id);
    }
    expect(ids.size).toBe(50);
  });

  it('binds ciphertext to email, challenge and deployment key and rejects tampering or malformed envelopes', () => {
    const crypto = createStaffEmailCodeCrypto(key);
    const issued = crypto.issue(email);
    const parts = issued.sealedCode.split('.');
    const damaged = [...parts];
    // Change a significant ciphertext bit, not an unused base64url padding bit.
    damaged[2] = (parts[2]![0] === 'A' ? 'B' : 'A') + parts[2]!.slice(1);
    for (const [recipient, id, sealed] of [
      ['other@example.test', issued.id, issued.sealedCode],
      [email, 'b'.repeat(43), issued.sealedCode],
      [email, issued.id, damaged.join('.')],
      [email, issued.id, 'invalid'],
    ])
      expect(() => crypto.openDelivery(recipient!, id!, sealed!)).toThrow(
        'Invalid staff email delivery',
      );
    const other = createStaffEmailCodeCrypto('b'.repeat(64));
    expect(() =>
      other.openDelivery(email, issued.id, issued.sealedCode),
    ).toThrow('Invalid staff email delivery');
    expect(other.digest(email, issued.id, '123456')).not.toBe(
      crypto.digest(email, issued.id, '123456'),
    );
  });

  it('uses equal-length timing-safe digest comparison and rejects corrupt digest encodings', () => {
    const crypto = createStaffEmailCodeCrypto(key);
    for (const invalid of ['', 'a', 'G'.repeat(64), 'a'.repeat(65)])
      expect(crypto.matches('a'.repeat(64), invalid)).toBe(false);
    expect(crypto.matches('a'.repeat(64), 'a'.repeat(64))).toBe(true);
    expect(crypto.matches('a'.repeat(64), 'b'.repeat(64))).toBe(false);
  });

  it('pseudonymizes trusted client addresses, normalizes IPv6 aliases and separates deployment keys', () => {
    const crypto = createStaffEmailCodeCrypto(key);
    expect(crypto.clientKey('::ffff:127.0.0.1')).toBe(
      crypto.clientKey('127.0.0.1'),
    );
    expect(crypto.clientKey('127.0.0.1')).toMatch(/^[a-f0-9]{64}$/);
    expect(crypto.clientKey('2001:0db8:0:0:0:0:0:1')).toBe(
      crypto.clientKey('2001:db8::1'),
    );
    expect(crypto.clientKey('127.0.0.1')).not.toBe(
      crypto.clientKey('127.0.0.2'),
    );
    expect(crypto.clientKey('127.0.0.1')).not.toBe(
      createStaffEmailCodeCrypto('b'.repeat(64)).clientKey('127.0.0.1'),
    );
    for (const address of ['', 'client', '127.0.0.1, 127.0.0.2', '010.0.0.1'])
      expect(() => crypto.clientKey(address)).toThrow('Invalid client address');
  });
});
