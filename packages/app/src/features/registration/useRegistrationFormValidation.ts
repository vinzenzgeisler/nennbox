import { useCallback, useEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
  collectRegistrationErrors,
  focusRegistrationError,
  type FormError,
} from './registrationFormErrors.js';

export function useRegistrationFormValidation(
  formRef: RefObject<HTMLFormElement | null>,
  step: string | undefined,
  locale: 'de' | 'en',
) {
  const [feedback, setFeedback] = useState<{
    step: string | undefined;
    errors: FormError[];
  }>({ step, errors: [] });
  const [notice, setNotice] = useState<{
    step: string | undefined;
    count: number;
  } | null>(null);
  // A new logical step must discard feedback, including when returning quickly.
  if (feedback.step !== step) {
    setFeedback({ step, errors: [] });
    if (notice) setNotice(null);
  }
  const errors = feedback.step === step ? feedback.errors : [];
  const validate = useCallback(() => {
    const form = formRef.current;
    if (!form) return true;
    flushSync(() => form.dispatchEvent(new Event('registration-validate')));
    const found = collectRegistrationErrors(form, locale);
    setFeedback({ step, errors: found });
    setNotice(found.length ? { step, count: found.length } : null);
    if (found[0]) {
      const firstId = found[0].id;
      requestAnimationFrame(() => focusRegistrationError(firstId));
    }
    return found.length === 0;
  }, [formRef, locale, step]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const update = () => {
      setFeedback((previous) =>
        previous.step === step && previous.errors.length
          ? { step, errors: collectRegistrationErrors(form, locale) }
          : previous,
      );
    };
    form.addEventListener('registration-errors-change', update);
    form.addEventListener('registration-show-errors', validate);
    return () => {
      form.removeEventListener('registration-errors-change', update);
      form.removeEventListener('registration-show-errors', validate);
    };
  }, [formRef, locale, step, validate]);
  return {
    errors,
    validate,
    missingCount:
      notice && notice.step === step && errors.length ? notice.count : 0,
  };
}
