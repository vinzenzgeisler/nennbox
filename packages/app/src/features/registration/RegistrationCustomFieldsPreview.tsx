import { useState } from 'react';
import type { RegistrationCustomField } from '@nennbox/contracts';
import { Field, SelectField } from '../../shared/registration-fields/index.js';

/** Local-only inputs: previewing a file never calls the upload API. */
export function RegistrationCustomFieldsPreview({
  fields,
}: {
  fields: RegistrationCustomField[];
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  return fields.map((field) => {
    const props = {
      label: field.label.de || field.key,
      required: field.required,
      value: values[field.key] ?? '',
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
      ) =>
        setValues((current) => ({
          ...current,
          [field.key]: event.target.value,
        })),
    };
    if (field.type === 'select' || field.type === 'yes_no')
      return (
        <SelectField key={field.key} {...props}>
          <option value="">Bitte wählen</option>
          {field.type === 'yes_no' ? (
            <>
              <option value="yes">Ja</option>
              <option value="no">Nein</option>
            </>
          ) : (
            field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label.de}
              </option>
            ))
          )}
        </SelectField>
      );
    if (field.type === 'file')
      return (
        <Field
          key={field.key}
          label={props.label}
          required={field.required}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hint="Nur Vorschau · die Datei wird nicht hochgeladen."
        />
      );
    return <Field key={field.key} {...props} />;
  });
}
