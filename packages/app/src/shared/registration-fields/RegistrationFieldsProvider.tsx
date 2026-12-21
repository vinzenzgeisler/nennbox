import { createContext, useContext, type ReactNode } from 'react';

export type RegistrationFieldsLocale = 'de' | 'en';
const LocaleContext = createContext<RegistrationFieldsLocale>('de');

export function RegistrationFieldsProvider({
  locale,
  children,
}: {
  locale: RegistrationFieldsLocale;
  children: ReactNode;
}) {
  return (
    <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
  );
}

export const useRegistrationFieldsLocale = () => useContext(LocaleContext);

export function useOptionalLabel(label: string, required?: boolean) {
  const locale = useRegistrationFieldsLocale();
  return required
    ? label
    : `${label} (${locale === 'de' ? 'freiwillig' : 'optional'})`;
}
