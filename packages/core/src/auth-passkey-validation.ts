import { staffPasskeyPolicy } from './auth-passkey.js';

function hasControlCharacters(value: string): boolean {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** Trims a user-supplied device name; empty or oversized labels are rejected. */
export function normalizePasskeyName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (
    !name ||
    name.length > staffPasskeyPolicy.maxNameLength ||
    hasControlCharacters(name)
  )
    return null;
  return name;
}

export function isValidPasskeyChallengeToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}
