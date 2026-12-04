import { portalDetailTranslations } from './portalDetailTranslations.js';
import type { ChangeRightKey } from '@nennbox/contracts';

/** German fallback for consumers outside the locale provider. */
export const portalFieldLabels: Record<ChangeRightKey, string> =
  portalDetailTranslations.de.fieldLabels;
export const numericFields = new Set<ChangeRightKey>([
  'year',
  'displacement',
  'cylinders',
]);
export const isHealthField = (key: ChangeRightKey) =>
  key === 'bloodGroup' || key === 'emergencyContact';
export function displayChangeValue(value: unknown): string {
  if (value == null || value === '') return '–';
  if (typeof value === 'object' && 'name' in value && 'phone' in value)
    return [value.name, value.phone].filter(Boolean).join(', ') || '–';
  return String(value);
}
