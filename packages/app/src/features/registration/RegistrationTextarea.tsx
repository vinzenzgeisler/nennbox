import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { Textarea } from '@nennbox/ui';
import { translations } from './registrationTranslations.js';
import { useRegistrationFieldsLocale } from '../../shared/registration-fields/index.js';

/** The public form's long answers use the same reveal/correct cycle as inputs. */
export function RegistrationTextarea({
  label,
  ...props
}: ComponentProps<typeof Textarea>) {
  const generated = useId();
  const id = props.id ?? `registration-text-${generated}`;
  const ref = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [invalid, setInvalid] = useState(false);
  const locale = useRegistrationFieldsLocale();
  const validate = () => {
    if (touched.current)
      setInvalid(
        !(ref.current?.querySelector('textarea')?.validity.valid ?? true),
      );
  };
  useEffect(() => {
    const control = ref.current?.querySelector('textarea');
    const reveal = () => {
      touched.current = true;
      setInvalid(!control?.validity.valid);
    };
    control?.form?.addEventListener('registration-validate', reveal);
    return () =>
      control?.form?.removeEventListener('registration-validate', reveal);
  }, []);
  useEffect(() => {
    ref.current
      ?.querySelector('textarea')
      ?.form?.dispatchEvent(new Event('registration-errors-change'));
  }, [invalid]);
  const error = invalid ? translations[locale].fieldCorrect : undefined;
  return (
    <div
      ref={ref}
      className="registration-field"
      onBlur={() => {
        touched.current = true;
        validate();
      }}
      onInput={validate}
      onChange={validate}
    >
      <Textarea
        {...props}
        id={id}
        aria-label={props['aria-label'] ?? label}
        label={
          props.required
            ? label
            : `${label} (${locale === 'de' ? 'freiwillig' : 'optional'})`
        }
        {...(error ? { error } : {})}
      />
    </div>
  );
}
