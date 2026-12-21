import type { Dispatch, SetStateAction } from 'react';
export type NumberAvailability = Record<number, boolean | null | 'error'>;
export async function lookupRegistrationNumber({
  value,
  index,
  lookup,
  setAvailability,
  organizationId,
  eventSlug,
}: {
  value: string;
  index: number;
  lookup: { current: Record<number, string> };
  setAvailability: Dispatch<SetStateAction<NumberAvailability>>;
  organizationId: string;
  eventSlug: string;
}) {
  lookup.current[index] = value;
  setAvailability((old) => ({ ...old, [index]: null }));
  if (!value.trim()) return;
  try {
    const response = await fetch(
      '/public/organizations/' +
        encodeURIComponent(organizationId) +
        '/events/' +
        encodeURIComponent(eventSlug) +
        '/registration/start-number?number=' +
        encodeURIComponent(value),
    );
    if (!response.ok) throw new Error('number-lookup-failed');
    const body = (await response.json()) as { available?: boolean };
    if (typeof body.available !== 'boolean')
      throw new Error('number-lookup-failed');
    if (lookup.current[index] === value)
      setAvailability((old) => ({ ...old, [index]: body.available === true }));
  } catch {
    if (lookup.current[index] === value)
      setAvailability((old) => ({ ...old, [index]: 'error' }));
  }
}
