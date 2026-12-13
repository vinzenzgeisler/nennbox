import { describe, expect, it } from 'vitest';
import {
  boundedStaffUserAgent,
  describeStaffDevice,
  formatStaffDevice,
} from './auth-device.js';
import {
  isValidPasskeyChallengeToken,
  normalizePasskeyName,
} from './auth-passkey.js';

describe('staff device description', () => {
  it('derives coarse browser and OS labels without exposing the raw agent', () => {
    const iphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';
    expect(describeStaffDevice(iphone)).toEqual({
      browser: 'Safari',
      os: 'iPhone',
    });
    expect(formatStaffDevice(iphone, 'de')).toBe('Safari · iPhone');
    const windowsChrome =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    expect(formatStaffDevice(windowsChrome, 'en')).toBe('Chrome · Windows');
    expect(formatStaffDevice(null, 'de')).toBe('Unbekanntes Gerät');
    expect(formatStaffDevice(undefined, 'en')).toBe('Unknown device');
  });

  it('bounds stored user agents and rejects invalid passkey labels or tokens', () => {
    expect(boundedStaffUserAgent('  Chrome  ')).toBe('Chrome');
    expect(boundedStaffUserAgent('x'.repeat(500))?.length).toBe(300);
    expect(boundedStaffUserAgent('   ')).toBeNull();
    expect(normalizePasskeyName('  Mein   iPhone ')).toBe('Mein iPhone');
    expect(normalizePasskeyName('   ')).toBeNull();
    expect(normalizePasskeyName('a'.repeat(101))).toBeNull();
    expect(normalizePasskeyName('bad\u0000name')).toBeNull();
    expect(isValidPasskeyChallengeToken('a'.repeat(43))).toBe(true);
    expect(isValidPasskeyChallengeToken('a'.repeat(42))).toBe(false);
  });
});
