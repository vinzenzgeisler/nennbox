import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { isIP } from 'node:net';
import { ProviderError, type StaffEmailCodeCrypto } from '@nennbox/core';

/** Standard-library primitives only. Explicit deployment secret, no fallback key. */
export function createStaffEmailCodeCrypto(
  secret: string,
): StaffEmailCodeCrypto & {
  clientKey(address: string): string;
  openDelivery(email: string, challengeId: string, sealedCode: string): string;
} {
  if (!/^[0-9a-f]{64}$/i.test(secret))
    throw new ProviderError(
      'not_configured',
      'Staff email-code key is not configured',
    );
  const root = Buffer.from(secret, 'hex');
  const key = (purpose: string) =>
    createHmac('sha256', root)
      .update('nennbox/staff-email-code/v1/' + purpose)
      .digest();
  const hashKey = key('proof'),
    deliveryKey = key('delivery'),
    rateKey = key('rate');
  const context = (email: string, id: string) =>
    Buffer.from(JSON.stringify(['nennbox/staff-email-code/v1', email, id]));
  const digest = (email: string, id: string, code: string) =>
    createHmac('sha256', hashKey)
      .update(JSON.stringify([email, id, code]))
      .digest('hex');
  return {
    digest,
    matches(stored, supplied) {
      return (
        /^[0-9a-f]{64}$/.test(stored) &&
        /^[0-9a-f]{64}$/.test(supplied) &&
        timingSafeEqual(
          Buffer.from(stored, 'hex'),
          Buffer.from(supplied, 'hex'),
        )
      );
    },
    issue(email) {
      const id = randomBytes(32).toString('base64url');
      const code = randomInt(1_000_000).toString().padStart(6, '0');
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', deliveryKey, iv);
      cipher.setAAD(context(email, id));
      const encrypted = Buffer.concat([
        cipher.update(code, 'utf8'),
        cipher.final(),
      ]);
      return {
        id,
        codeHash: digest(email, id, code),
        sealedCode: [
          'v1',
          iv.toString('base64url'),
          encrypted.toString('base64url'),
          cipher.getAuthTag().toString('base64url'),
        ].join('.'),
      };
    },
    openDelivery(email, challengeId, sealedCode) {
      // Only the mail worker may decrypt transiently; never persist/log its return.
      try {
        if (
          !/^[A-Za-z0-9_-]{43}$/.test(challengeId) ||
          !/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{8}\.[A-Za-z0-9_-]{22}$/.test(
            sealedCode,
          )
        )
          throw new Error('Invalid envelope');
        const [, iv, encrypted, tag] = sealedCode.split('.');
        const decipher = createDecipheriv(
          'aes-256-gcm',
          deliveryKey,
          Buffer.from(iv!, 'base64url'),
        );
        decipher.setAAD(context(email, challengeId));
        decipher.setAuthTag(Buffer.from(tag!, 'base64url'));
        const code = Buffer.concat([
          decipher.update(Buffer.from(encrypted!, 'base64url')),
          decipher.final(),
        ]).toString('utf8');
        if (!/^[0-9]{6}$/.test(code)) throw new Error('Invalid code');
        return code;
      } catch {
        throw new ProviderError(
          'invalid_input',
          'Invalid staff email delivery',
        );
      }
    },
    clientKey(address) {
      const canonical = canonicalClientAddress(address);
      return createHmac('sha256', rateKey).update(canonical).digest('hex');
    },
  };
}

function canonicalClientAddress(address: string): string {
  const family = isIP(address);
  if (family === 4) return address;
  if (family === 6) {
    try {
      const host = new URL('http://[' + address + ']').hostname;
      const mapped = /^\[::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})\]$/.exec(host);
      if (!mapped) return host;
      const upper = Number.parseInt(mapped[1]!, 16),
        lower = Number.parseInt(mapped[2]!, 16);
      return [upper >>> 8, upper & 255, lower >>> 8, lower & 255].join('.');
    } catch {
      /* Scoped/link-local zone IDs are not canonical public client keys. */
    }
  }
  throw new ProviderError('invalid_input', 'Invalid client address');
}
