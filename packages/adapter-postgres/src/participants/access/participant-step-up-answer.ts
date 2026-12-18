/** Spaces, hyphens and case do not matter for a postal code. */
export const normalizePostalCode = (value: string | null | undefined) =>
  (value ?? '')
    .normalize('NFKC')
    .replace(/[\s\-\u2010-\u2015\u2212]+/g, '')
    .toLowerCase();

/**
 * Normalizes a typed answer against the stored code. A leading country
 * prefix of 1-3 letters ("D-12345", "CH 8000") is dropped, but only when the
 * stored code starts with a digit, so letter-bearing formats keep working.
 */
export const normalizePostalAnswer = (
  answer: string | null | undefined,
  stored: string | null | undefined,
) => {
  const reference = normalizePostalCode(stored);
  const typed = normalizePostalCode(answer);
  if (!/^\d/.test(reference)) return typed;
  return typed.replace(/^[a-z]{1,3}(?=\d)/, '');
};

/** ISO `JJJJ-MM-TT` (date field) or `TT.MM.JJJJ` (typed); anything else never matches. */
export const normalizeBirthDate = (value: string | null | undefined) => {
  const text = (value ?? '').normalize('NFKC').replace(/\s+/g, '');
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const parts = iso
    ? { y: iso[1]!, m: iso[2]!, d: iso[3]! }
    : german
      ? { y: german[3]!, m: german[2]!, d: german[1]! }
      : null;
  if (!parts) return '';
  return `${parts.y}-${parts.m.padStart(2, '0')}-${parts.d.padStart(2, '0')}`;
};
