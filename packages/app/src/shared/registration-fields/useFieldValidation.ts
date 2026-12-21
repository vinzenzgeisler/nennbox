import { useEffect, useId, useRef, useState } from 'react';
import { useRegistrationFieldsLocale } from './RegistrationFieldsProvider.js';

export const REGISTRATION_VALIDATE_EVENT = 'registration-validate';
export const REGISTRATION_ERRORS_CHANGE_EVENT = 'registration-errors-change';
type Control = HTMLInputElement | HTMLSelectElement;

function validationMessage(control: Control, locale: 'de' | 'en') {
  if (control.disabled || control.validity.valid) return '';
  const de = locale === 'de';
  const validity = control.validity;
  if (validity.valueMissing) {
    if (control instanceof HTMLInputElement && control.type === 'checkbox')
      return de ? 'Bitte bestätige diesen Punkt.' : 'Please confirm this item.';
    if (control instanceof HTMLSelectElement)
      return de ? 'Bitte wähle eine Option.' : 'Please select an option.';
    return de ? 'Bitte fülle dieses Feld aus.' : 'Please fill in this field.';
  }
  if (
    validity.typeMismatch &&
    control instanceof HTMLInputElement &&
    control.type === 'email'
  )
    return de
      ? 'Bitte gib eine gültige E-Mail-Adresse ein.'
      : 'Please enter a valid email address.';
  if (validity.customError) return control.validationMessage;
  if (control instanceof HTMLInputElement) {
    if (validity.rangeUnderflow)
      return de
        ? `Bitte gib einen Wert ab ${control.min} ein.`
        : `Please enter a value of at least ${control.min}.`;
    if (validity.rangeOverflow)
      return de
        ? `Bitte gib einen Wert bis ${control.max} ein.`
        : `Please enter a value no greater than ${control.max}.`;
    if (validity.tooShort)
      return de
        ? `Bitte gib mindestens ${control.minLength} Zeichen ein.`
        : `Please enter at least ${control.minLength} characters.`;
    if (validity.tooLong)
      return de
        ? `Bitte gib höchstens ${control.maxLength} Zeichen ein.`
        : `Please enter no more than ${control.maxLength} characters.`;
  }
  return de
    ? 'Bitte prüfe das Format deiner Angabe.'
    : 'Please check the format of your entry.';
}

/** Values are retained; untouched controls stay quiet until blur or form validation. */
export function useFieldValidation(
  explicitId?: string,
  externalError?: string,
) {
  const generatedId = useId();
  const id = explicitId ?? `registration-${generatedId}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [state, setState] = useState({
    revealed: false,
    nativeErrors: { de: '', en: '' },
  });
  const locale = useRegistrationFieldsLocale();
  const error = state.revealed
    ? externalError || state.nativeErrors[locale]
    : undefined;

  useEffect(() => {
    const container = containerRef.current;
    const control = container?.querySelector<Control>('input, select');
    if (!control) return;
    const form = control.form;
    const validate = () => {
      if (!touched.current) return;
      const nativeErrors = {
        de: validationMessage(control, 'de'),
        en: validationMessage(control, 'en'),
      };
      setState((previous) =>
        previous.revealed &&
        previous.nativeErrors.de === nativeErrors.de &&
        previous.nativeErrors.en === nativeErrors.en
          ? previous
          : { revealed: true, nativeErrors },
      );
    };
    const reveal = () => {
      touched.current = true;
      validate();
    };
    control.addEventListener('blur', reveal);
    control.addEventListener('input', validate);
    control.addEventListener('change', validate);
    form?.addEventListener(REGISTRATION_VALIDATE_EVENT, reveal);
    // Dependent fields can change required/disabled without receiving input.
    const observer = new MutationObserver(validate);
    observer.observe(control, {
      attributes: true,
      attributeFilter: [
        'required',
        'disabled',
        'value',
        'min',
        'max',
        'minlength',
        'maxlength',
        'pattern',
        'step',
        'type',
      ],
    });
    return () => {
      observer.disconnect();
      control.removeEventListener('blur', reveal);
      control.removeEventListener('input', validate);
      control.removeEventListener('change', validate);
      form?.removeEventListener(REGISTRATION_VALIDATE_EVENT, reveal);
    };
  }, []);

  useEffect(() => {
    const form =
      containerRef.current?.querySelector<Control>('input, select')?.form;
    form?.dispatchEvent(
      new CustomEvent(REGISTRATION_ERRORS_CHANGE_EVENT, {
        bubbles: true,
        detail: { id, error: error ?? null },
      }),
    );
    return () => {
      if (error)
        form?.dispatchEvent(
          new CustomEvent(REGISTRATION_ERRORS_CHANGE_EVENT, {
            bubbles: true,
            detail: { id, error: null },
          }),
        );
    };
  }, [error, id]);

  return { id, containerRef, error };
}
