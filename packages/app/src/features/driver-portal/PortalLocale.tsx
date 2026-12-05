import { createContext, useContext, type ReactNode } from 'react';
import {
  portalDetailTranslations,
  type PortalDetailTranslations,
} from './portalDetailTranslations.js';

export type PortalLocale = 'de' | 'en';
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
