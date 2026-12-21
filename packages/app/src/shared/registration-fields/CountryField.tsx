import { useMemo } from 'react';
import { SelectField, type SelectFieldProps } from './SelectField.js';
import { useRegistrationFieldsLocale } from './RegistrationFieldsProvider.js';
import { countryOptions } from './countries.js';

export type CountryFieldProps = Omit<SelectFieldProps, 'children'> & {
  emptyLabel?: string;
};

export function CountryField({ emptyLabel, ...props }: CountryFieldProps) {
  const locale = useRegistrationFieldsLocale();
  const options = useMemo(() => countryOptions(locale), [locale]);
  return (
    <SelectField {...props}>
      <option value="">
        {emptyLabel ?? (locale === 'de' ? 'Bitte auswählen' : 'Please select')}
      </option>
      {options.map(({ code, label }) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </SelectField>
  );
}
