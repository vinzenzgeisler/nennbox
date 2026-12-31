import {
  EventLanguagesSchema,
  EventContentTranslationsSchema,
} from '@nennbox/contracts';
import type { EventInput, EventPatch } from './events.js';

export function validateEventInput(
  input: EventInput | EventPatch,
  partial = false,
): void {
  if (
    input.languages !== undefined &&
    !EventLanguagesSchema.safeParse(input.languages).success
  )
    throw new Error('Invalid event languages');
  if (
    input.translations !== undefined &&
    !EventContentTranslationsSchema.safeParse(input.translations).success
  )
    throw new Error('Invalid event translations');
  for (const [key, max] of [
    ['organizerName', 160],
    ['organizerAddress', 1000],
    ['arrivalNotes', 10000],
    ['paddockNotes', 10000],
  ] as const) {
    const value = input[key];
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== 'string' || value.length > max)
    )
      throw new Error('Invalid event information');
  }
  if (
    input.orgaCodePrefix !== undefined &&
    input.orgaCodePrefix !== null &&
    !/^[A-Z0-9]{1,12}$/.test(input.orgaCodePrefix.trim().toUpperCase())
  )
    throw new Error('Invalid organization code prefix');
  if (
    (!partial || 'slug' in input) &&
    (!input.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug))
  )
    throw new Error('Invalid event slug');
  if (
    (!partial || 'name' in input) &&
    (!input.name?.trim() || input.name.length > 160)
  )
    throw new Error('Invalid event name');
  if (
    (!partial || 'startsOn' in input) &&
    (!input.startsOn || Number.isNaN(Date.parse(input.startsOn)))
  )
    throw new Error('Invalid event start date');
  if (
    (!partial || 'endsOn' in input) &&
    (!input.endsOn || Number.isNaN(Date.parse(input.endsOn)))
  )
    throw new Error('Invalid event end date');
  const start = input.startsOn;
  const end = input.endsOn;
  if (start && end && end < start)
    throw new Error('Event end date precedes start date');
  for (const key of ['registrationOpensAt', 'registrationClosesAt'] as const) {
    const value = input[key];
    if (
      value !== undefined &&
      value !== null &&
      (!Number.isFinite(Date.parse(value)) || !/[+-]\d\d:\d\d$|Z$/i.test(value))
    )
      throw new Error(`Invalid ${key}`);
  }
  const opens = input.registrationOpensAt;
  const closes = input.registrationClosesAt;
  if (opens && closes && Date.parse(closes) < Date.parse(opens))
    throw new Error('Registration close precedes open');
}
