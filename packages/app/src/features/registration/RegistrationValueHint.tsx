import { createContext, useContext } from 'react';
import type { RegistrationFormConfigPatch } from '@nennbox/contracts';

export const RegistrationOverrideContext =
  createContext<RegistrationFormConfigPatch | null>(null);

/** Field-local presentation only; authorization remains on the server. */
export function RegistrationValueHint({
  area,
  field,
}: {
  area: keyof RegistrationFormConfigPatch;
  field?: string;
}) {
  const overrides = useContext(RegistrationOverrideContext);
  if (!overrides) return null;
  const value = overrides[area];
  const inherited = field
    ? !value || typeof value !== 'object' || !Object.hasOwn(value, field)
    : value === undefined;
  return (
    <small>
      {inherited ? 'Vom Verein geerbt. ' : 'Eigener Veranstaltungswert. '}
      Änderungen gelten nur für diese Veranstaltung.
    </small>
  );
}
