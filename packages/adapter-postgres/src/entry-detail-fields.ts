type Scalar = string | number | null;

export function diff(current: object, patch: object) {
  const changes: Record<string, { from: Scalar; to: Scalar }> = {};
  for (const [key, to] of Object.entries(patch) as Array<
    [string, Scalar | undefined]
  >)
    if (to !== undefined && (current as Record<string, unknown>)[key] !== to)
      changes[key] = {
        from: ((current as Record<string, unknown>)[key] as Scalar) ?? null,
        to,
      };
  return changes;
}

export const identityKeys = ['firstName', 'lastName', 'dateOfBirth', 'country'];
export const pick = (source: object, keys: string[], include: boolean) =>
  Object.fromEntries(
    Object.entries(source).filter(([key]) => keys.includes(key) === include),
  );
