import { describe, expect, it } from 'vitest';
import { staffPasskeyHostSupported } from './staff-passkey-capability.js';
describe('canonical RP host capability', () => {
  it.each([
    'http://127.0.0.1',
    'https://127.0.0.1',
    'https://[::1]',
    'https://internal',
    'https://co.uk',
    'https://github.io',
    'https://com',
    'http://example.com',
    'https://bad_label.example',
    'https://example.com.',
  ])('disables unsuitable %s', (origin) => {
    expect(staffPasskeyHostSupported(origin)).toBe(false);
  });
  it.each([
    'http://localhost:5173',
    'https://localhost',
    'https://nennbox.example.com',
  ])('allows %s', (origin) => {
    expect(staffPasskeyHostSupported(origin)).toBe(true);
  });
});
