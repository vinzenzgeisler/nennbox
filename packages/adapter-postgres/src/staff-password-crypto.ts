import { randomBytes } from 'node:crypto';
import { Algorithm, Version, hash, verify } from '@node-rs/argon2';
import type { StaffPasswordCrypto } from '@nennbox/core';

/** RFC 9106 memory-constrained recommendation; native library verification. */
export const staffArgon2Options = Object.freeze({
  algorithm: Algorithm.Argon2id,
  version: Version.V0x13,
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 4,
  outputLen: 32,
});

// Bound native memory/CPU work across all accounts. Reject overload rather than
// enqueueing unbounded password material in memory. HTTP maps it to a generic 503.
let running = 0;
async function bounded<T>(task: () => Promise<T>): Promise<T> {
  if (running >= 2) throw new Error('Password service busy');
  running++;
  try {
    return await task();
  } finally {
    running--;
  }
}

let dummy: Promise<string> | undefined;
const encoded =
  /^\$argon2id\$v=19\$m=65536,t=3,p=4\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/;

export function createStaffPasswordCrypto(): StaffPasswordCrypto {
  return {
    hash: (password) =>
      bounded(() => hash(password.normalize('NFC'), staffArgon2Options)),
    verify: (stored, password) =>
      bounded(async () => {
        // Generated once from random material; never a usable account credential.
        dummy ??= hash(randomBytes(32), staffArgon2Options);
        const fallback = await dummy;
        const valid = stored !== null && encoded.test(stored);
        // The library performs the constant-time hash comparison. Never compare
        // password strings or encoded hashes in JavaScript.
        const matches = await verify(
          valid ? stored : fallback,
          password.normalize('NFC'),
        );
        return valid && matches;
      }),
  };
}
