import { describe, expect, it } from 'vitest';
import { hash } from '@node-rs/argon2';
import {
  createStaffPasswordCrypto,
  staffArgon2Options,
} from './staff-password-crypto.js';

describe('Argon2id password adapter', () => {
  const crypto = createStaffPasswordCrypto();
  it('uses the pinned Argon2id v19 parameters and unique random salts', async () => {
    const first = await crypto.hash('Verein am See seit 1987');
    const second = await crypto.hash('Verein am See seit 1987');
    expect(first).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain('Verein');
    expect(staffArgon2Options.outputLen).toBe(32);
    expect(await crypto.verify(first, 'Verein am See seit 1987')).toBe(true);
    expect(await crypto.verify(first, 'Verein am See seit 1988')).toBe(false);
  });
  it('verifies supported historical parameters and identifies the target policy', async () => {
    const historical = await hash('Verein am See seit 1987', {
      ...staffArgon2Options,
      timeCost: 4,
    });
    expect(await crypto.verify(historical, 'Verein am See seit 1987')).toBe(
      true,
    );
    expect(await crypto.verify(historical, 'wrong password')).toBe(false);
    expect(crypto.needsRehash(historical)).toBe(true);
    expect(
      crypto.needsRehash(await crypto.hash('Verein am See seit 1987')),
    ).toBe(false);
  });
  it('runs dummy verification for unknown, unset or malformed credentials', async () => {
    expect(await crypto.verify(null, 'Verein am See seit 1987')).toBe(false);
    expect(await crypto.verify('not a hash', 'Verein am See seit 1987')).toBe(
      false,
    );
  });
  it('normalizes Unicode to NFC without trimming whitespace', async () => {
    const hash = await crypto.hash('  Öl auf dem grünen See  ');
    expect(await crypto.verify(hash, '  Öl auf dem grünen See  ')).toBe(true);
    expect(await crypto.verify(hash, 'Öl auf dem grünen See')).toBe(false);
    expect(await crypto.verify(hash, '  Öl auf dem grünen See  ')).toBe(true);
  });
});
