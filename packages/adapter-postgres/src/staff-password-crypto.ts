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
// Accepted PHC policy v1: Argon2id v19, bounded costs and encoding lengths.
// Older policies remain verifiable; only new hashes use staffArgon2Options.
function parameters(stored: string) {
  const match =
    /^\$argon2id\$v=19\$m=([1-9]\d{0,5}),t=([1-9]\d?),p=([1-8])\$([A-Za-z0-9+/]{11,86})\$([A-Za-z0-9+/]{22,86})$/.exec(
      stored,
    );
  if (!match) return null;
  const [, memory, time, lanes, salt, digest] = match;
  const m = Number(memory),
    t = Number(time),
    p = Number(lanes);
  if (m < 8 * p || m > 262_144 || t > 10) return null;
  const saltBytes = Buffer.from(salt!, 'base64');
  const digestBytes = Buffer.from(digest!, 'base64');
  if (
    saltBytes.length < 8 ||
    saltBytes.length > 64 ||
    digestBytes.length < 16 ||
    digestBytes.length > 64 ||
    saltBytes.toString('base64').replace(/=+$/, '') !== salt ||
    digestBytes.toString('base64').replace(/=+$/, '') !== digest
  )
    return null;
  return {
    m,
    t,
    p,
    saltLength: saltBytes.length,
    outputLength: digestBytes.length,
  };
}

export function createStaffPasswordCrypto(): StaffPasswordCrypto {
  return {
    hash: (password) =>
      bounded(() => hash(password.normalize('NFC'), staffArgon2Options)),
    needsRehash(stored) {
      const policy = parameters(stored);
      return (
        !policy ||
        policy.m !== staffArgon2Options.memoryCost ||
        policy.t !== staffArgon2Options.timeCost ||
        policy.p !== staffArgon2Options.parallelism ||
        policy.saltLength !== 16 ||
        policy.outputLength !== staffArgon2Options.outputLen
      );
    },
    verify: (stored, password) =>
      bounded(async () => {
        // Generated once from random material; never a usable account credential.
        dummy ??= hash(randomBytes(32), staffArgon2Options);
        const fallback = await dummy;
        const valid = stored !== null && parameters(stored) !== null;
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
