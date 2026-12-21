export type FormError = { id: string; label: string; message: string };
export function collectRegistrationErrors(
  form: HTMLFormElement,
  locale: 'de' | 'en',
): FormError[] {
  return Array.from(
    form.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >('input, select, textarea'),
  )
    .filter(
      (control) =>
        !control.disabled &&
        !control.closest('[hidden]') &&
        (!control.validity.valid ||
          control.getAttribute('aria-invalid') === 'true'),
    )
    .map((control) => {
      const label =
        control.getAttribute('aria-label') ??
        control.labels?.[0]?.querySelector('span')?.textContent ??
        control.name;
      const message =
        control
          .getAttribute('aria-describedby')
          ?.split(' ')
          .map((id) => document.getElementById(id)?.textContent)
          .filter(Boolean)
          .join(' ') ||
        (locale === 'de'
          ? control.validity.typeMismatch
            ? 'Bitte gib eine gültige E-Mail-Adresse ein.'
            : 'Bitte fülle dieses Feld korrekt aus.'
          : control.validity.typeMismatch
            ? 'Please enter a valid email address.'
            : 'Please complete this field correctly.');
      return { id: control.id, label, message };
    });
}

/** Error links also reveal optional sections the entrant has collapsed. */
export function focusRegistrationError(id: string) {
  const control = document.getElementById(id);
  for (
    let parent = control?.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  control?.focus({ preventScroll: true });
  // Reveal the complete field, including its description/error below the input.
  (control?.closest('.registration-field') ?? control)?.scrollIntoView?.({
    block: 'nearest',
  });
}
