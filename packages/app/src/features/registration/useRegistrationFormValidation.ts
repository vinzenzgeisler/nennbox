import { useEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  collectRegistrationErrors,
  type FormError,
} from './registrationFormErrors.js';
export function useRegistrationFormValidation(
  formRef: RefObject<HTMLFormElement | null>,
  step: string | undefined,
  locale: 'de' | 'en',
) {
  const [summary, setSummary] = useState<{
    step: string | undefined;
    errors: FormError[];
  }>({ step, errors: [] });
  const errors = summary.step === step ? summary.errors : [];
  const shown = errors.length > 0;
  const validate = () => {
    const form = formRef.current;
    if (!form) return true;
    flushSync(() => form.dispatchEvent(new Event('registration-validate')));
    const found = collectRegistrationErrors(form, locale);
    setSummary({ step, errors: found });
    if (found.length)
      requestAnimationFrame(() =>
        document.getElementById('registration-errors')?.focus(),
      );
    return found.length === 0;
  };
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const update = () => {
      if (shown)
        setSummary({ step, errors: collectRegistrationErrors(form, locale) });
    };
    const reveal = () => {
      flushSync(() => form.dispatchEvent(new Event('registration-validate')));
      setSummary({ step, errors: collectRegistrationErrors(form, locale) });
      requestAnimationFrame(() =>
        document.getElementById('registration-errors')?.focus(),
      );
    };
    form.addEventListener('registration-errors-change', update);
    form.addEventListener('registration-show-errors', reveal);
    return () => {
      form.removeEventListener('registration-errors-change', update);
      form.removeEventListener('registration-show-errors', reveal);
    };
  }, [formRef, locale, step, shown]);
  return { errors, validate };
}
