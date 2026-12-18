/** Interface language and participant communication language are separate contracts. */
export const adminLocales = ['de', 'en'] as const;
export const participantLocales = ['de', 'en', 'cs', 'pl'] as const;
export type AdminLocale = (typeof adminLocales)[number];
export type ParticipantLocale = (typeof participantLocales)[number];
export type PluralCategory = Intl.LDMLPluralRule;
export type PluralMessage = Readonly<
  Partial<Record<PluralCategory, string>> & { other: string }
>;
export type Message = string | PluralMessage;
export type CatalogMessages = Readonly<Record<string, Message>>;
export type TranslationStatus =
  'source' | 'translated' | 'machine-review-pending';
export type MessageCatalog<K extends string = string> = {
  readonly metadata: {
    readonly status: TranslationStatus;
    readonly note?: string;
  };
  readonly messages: Readonly<Record<K, Message>>;
};
export type CatalogSet<K extends string = string> = Readonly<
  { de: MessageCatalog<K> } & Partial<
    Record<ParticipantLocale, MessageCatalog<K>>
  >
>;

/** Unknown input falls back to German; this never enables a language for an event. */
export function resolveParticipantLocale(
  value?: string | null,
): ParticipantLocale {
  const language = value?.trim().toLowerCase().split(/[-_]/)[0];
  return participantLocales.find((locale) => locale === language) ?? 'de';
}

export function formatNumber(
  value: number,
  locale?: string | null,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(
    resolveParticipantLocale(locale),
    options,
  ).format(value);
}

/** Instants require an explicit event/user timezone, never the host default. */
export function formatDate(
  value: Date | number,
  locale: string | null | undefined,
  options: Intl.DateTimeFormatOptions & { timeZone: string },
): string {
  return new Intl.DateTimeFormat(
    resolveParticipantLocale(locale),
    options,
  ).format(value);
}

/** Plain text only: callers remain responsible for their output context's escaping. */
export function translate<K extends string>(
  catalogs: CatalogSet<K>,
  locale: string | null | undefined,
  key: K,
  parameters: Readonly<Record<string, string | number>> = {},
): string {
  const language = resolveParticipantLocale(locale);
  const localized = catalogs[language]?.messages[key];
  const message = localized ?? catalogs.de.messages[key];
  // The language of the actual message decides plural rules, including DE fallback.
  const messageLocale = localized === undefined ? 'de' : language;
  if (message === undefined)
    throw new Error('Missing German i18n message: ' + key);
  let template: string;
  if (typeof message === 'string') template = message;
  else {
    const count = parameters.count;
    if (typeof count !== 'number' || !Number.isFinite(count))
      throw new Error('Plural message requires a finite count: ' + key);
    template =
      message[new Intl.PluralRules(messageLocale).select(count)] ??
      message.other;
  }
  return template.replace(/{([A-Za-z][A-Za-z0-9_]*)}/g, (_, name: string) => {
    const value = parameters[name];
    if (value === undefined) throw new Error('Missing i18n parameter: ' + name);
    return String(value);
  });
}
