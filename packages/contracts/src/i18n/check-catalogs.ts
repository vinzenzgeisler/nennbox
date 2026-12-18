import { participantLocales, type ParticipantLocale } from '../i18n.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const placeholders = (text: string) =>
  [
    ...new Set(
      [...text.matchAll(/{([A-Za-z][A-Za-z0-9_]*)}/g)].map((match) => match[1]),
    ),
  ]
    .sort()
    .join(',');

/** Runtime checking also protects JS-authored/imported catalogs and CI fixtures. */
export function checkCatalogs(
  name: string,
  catalogs: unknown,
  locales: readonly ParticipantLocale[] = participantLocales,
): string[] {
  const errors: string[] = [];
  if (
    !isRecord(catalogs) ||
    !isRecord(catalogs.de) ||
    !isRecord(catalogs.de.messages)
  )
    return [name + ': missing German source catalog'];
  const source = catalogs.de.messages;
  const sourceKeys = Object.keys(source).sort();
  for (const locale of Object.keys(catalogs))
    if (!locales.includes(locale as ParticipantLocale))
      errors.push(name + '/' + locale + ': unexpected locale');
  for (const locale of locales) {
    const prefix = name + '/' + locale;
    const catalog = catalogs[locale];
    if (!isRecord(catalog) || !isRecord(catalog.messages)) {
      errors.push(prefix + ': missing catalog');
      continue;
    }
    const metadata = catalog.metadata;
    if (
      !isRecord(metadata) ||
      !['source', 'translated', 'machine-review-pending'].includes(
        String(metadata.status),
      )
    )
      errors.push(prefix + ': invalid translation status');
    if (
      isRecord(metadata) &&
      metadata.status === 'machine-review-pending' &&
      (typeof metadata.note !== 'string' || !metadata.note.trim())
    )
      errors.push(prefix + ': machine translation requires a review note');
    const messages = catalog.messages;
    for (const key of sourceKeys)
      if (!Object.hasOwn(messages, key))
        errors.push(prefix + ': missing key ' + key);
    for (const key of Object.keys(messages).sort())
      if (!Object.hasOwn(source, key))
        errors.push(prefix + ': unexpected key ' + key);
    for (const key of sourceKeys) {
      if (!Object.hasOwn(messages, key)) continue;
      const message = messages[key];
      const reference = source[key];
      const messagePrefix = prefix + '/' + key;
      const forms = isRecord(message) ? Object.values(message) : [message];
      if (
        forms.length === 0 ||
        forms.some((form) => typeof form !== 'string' || !form.trim())
      ) {
        errors.push(messagePrefix + ': messages must be non-empty strings');
        continue;
      }
      if (
        typeof message !== typeof reference ||
        isRecord(message) !== isRecord(reference)
      )
        errors.push(messagePrefix + ': message kind differs from German');
      if (isRecord(message)) {
        const categories = new Intl.PluralRules(locale).resolvedOptions()
          .pluralCategories;
        for (const category of categories)
          if (!Object.hasOwn(message, category))
            errors.push(messagePrefix + ': missing plural form ' + category);
        for (const category of Object.keys(message))
          if (!categories.includes(category as Intl.LDMLPluralRule))
            errors.push(messagePrefix + ': unexpected plural form ' + category);
      }
      const referenceForms = isRecord(reference)
        ? Object.values(reference)
        : [reference];
      const expected =
        typeof referenceForms[0] === 'string'
          ? placeholders(referenceForms[0])
          : '';
      for (const form of forms)
        if (typeof form === 'string' && placeholders(form) !== expected)
          errors.push(
            messagePrefix +
              ': placeholders differ from German (' +
              expected +
              ')',
          );
    }
  }
  return errors;
}
