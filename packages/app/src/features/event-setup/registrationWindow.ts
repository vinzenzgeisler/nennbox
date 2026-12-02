/** datetime-local values are explicitly in the administrator's displayed time zone. */
export function localRegistrationTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19);
}

export function registrationInstant(value?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (
    !Number.isFinite(date.getTime()) ||
    localRegistrationTime(date.toISOString()) !==
      (value.length === 16 ? value + ':00' : value)
  )
    throw new Error('Ungültige Ortszeit im Nennzeitraum (Zeitumstellung).');
  return date.toISOString();
}

export function registrationWindow(draft: {
  registrationOpensAt?: string;
  registrationClosesAt?: string;
  registrationOriginals?: {
    registrationOpensAt?: string | null | undefined;
    registrationClosesAt?: string | null | undefined;
  };
}) {
  const instant = (key: 'registrationOpensAt' | 'registrationClosesAt') => {
    const original = draft.registrationOriginals?.[key];
    return original && localRegistrationTime(original) === draft[key]
      ? original
      : registrationInstant(draft[key]);
  };
  const registrationOpensAt = instant('registrationOpensAt');
  const registrationClosesAt = instant('registrationClosesAt');
  if (
    registrationOpensAt &&
    registrationClosesAt &&
    Date.parse(registrationClosesAt) < Date.parse(registrationOpensAt)
  )
    throw new Error('Der Nennschluss muss am oder nach dem Nennbeginn liegen.');
  return { registrationOpensAt, registrationClosesAt };
}
