import { createContext, useContext, type ReactNode } from 'react';
import type { ParticipantLocale } from '@nennbox/contracts';
import {
  portalDetailTranslations,
  type PortalDetailTranslations,
} from './portalDetailTranslations.js';

// The portal remains DE/EN until its complete participant-language rollout.
export type PortalLocale = Extract<ParticipantLocale, 'de' | 'en'>;
const PortalLocaleContext = createContext<{
  locale: PortalLocale;
  t: PortalDetailTranslations;
}>({ locale: 'de', t: portalDetailTranslations.de });

export function PortalLocaleProvider({
  children,
  locale,
}: {
  children: ReactNode;
  locale: PortalLocale;
}) {
  return (
    <PortalLocaleContext.Provider
      value={{ locale, t: portalDetailTranslations[locale] }}
    >
      {children}
    </PortalLocaleContext.Provider>
  );
}

export const usePortalLocale = () => useContext(PortalLocaleContext);
