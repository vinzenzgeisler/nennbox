import type { RegistrationFormConfigPatch } from '@nennbox/contracts';

/** Existing event-owned references cannot be re-saved without a provenance contract. */
export function hasEventAssetOverrides(
  patch: RegistrationFormConfigPatch,
): boolean {
  return Object.entries(patch.branding ?? {}).some(
    ([key, value]) =>
      key.endsWith('ObjectId') && value !== null && value !== undefined,
  );
}
