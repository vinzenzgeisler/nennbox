// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  Checkbox,
  CountryField,
  Field,
  SelectField,
  RegistrationFieldsProvider,
  REGISTRATION_ERRORS_CHANGE_EVENT,
  REGISTRATION_VALIDATE_EVENT,
} from './index.js';

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(children: ReactNode, locale: 'de' | 'en' = 'de') {
  act(() =>
    root.render(
      <RegistrationFieldsProvider locale={locale}>
        <form>{children}</form>
      </RegistrationFieldsProvider>,
    ),
  );
}
function blur(control: Element) {
  act(() => control.dispatchEvent(new FocusEvent('blur')));
}
function input(control: HTMLInputElement | HTMLSelectElement, value: string) {
  act(() => {
    control.value = value;
    control.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('reveals native errors after blur and clears them live with stable IDs and hints', async () => {
  render(
    <Field label="E-Mail" type="email" required hint="Bestätigungslink" />,
  );
  const control = container.querySelector('input')!;
  const id = control.id;
  expect(container.querySelector('.nb-error')).toBeNull();
  expect(control.getAttribute('aria-describedby')).toBe(`${id}-hint`);
  blur(control);
  expect(control.getAttribute('aria-invalid')).toBe('true');
  expect(container.querySelector('.nb-error')?.textContent).toContain(
    'Bitte fülle',
  );
  input(control, 'invalid');
  expect(container.querySelector('.nb-error')?.textContent).toContain(
    'gültige E-Mail-Adresse',
  );
  input(control, 'driver@example.test');
  expect(control.hasAttribute('aria-invalid')).toBe(false);
  expect(control.id).toBe(id);
  expect(control.value).toBe('driver@example.test');
  expect(document.getElementById(`${id}-hint`)?.textContent).toBe(
    'Bestätigungslink',
  );
  await act(async () => {});
});

it('gates external errors on blur and removes them when the caller corrects them', () => {
  render(
    <Field
      label="Telefon"
      error="Andere Nummer verwenden"
      value=""
      onChange={() => {}}
    />,
  );
  const control = container.querySelector('input')!;
  expect(container.querySelector('.nb-error')).toBeNull();
  blur(control);
  expect(container.querySelector('.nb-error')?.textContent).toBe(
    'Andere Nummer verwenden',
  );
  render(<Field label="Telefon" value="12345" onChange={() => {}} />);
  expect(container.querySelector('.nb-error')).toBeNull();
  expect(control.value).toBe('12345');
});

it('adds localized optional suffixes but never labels required fields optional', () => {
  render(
    <>
      <Field label="Name" />
      <SelectField label="Klasse" required />
      <Checkbox label="Updates" />
    </>,
  );
  expect(container.textContent).toContain('Name (freiwillig)');
  expect(container.textContent).toContain('Updates (freiwillig)');
  expect(container.textContent).not.toContain('Klasse (freiwillig)');
  render(<Field label="Name" />, 'en');
  expect(container.textContent).toContain('Name (optional)');
});

it('supports select hint/error ARIA and localizes validation', () => {
  render(
    <SelectField label="Class" required hint="Choose a class">
      <option value="">Choose</option>
      <option value="touring">Touring</option>
    </SelectField>,
    'en',
  );
  const control = container.querySelector('select')!;
  blur(control);
  expect(container.querySelector('.nb-error')?.textContent).toBe(
    'Please select an option.',
  );
  expect(control.getAttribute('aria-describedby')).toBe(`${control.id}-error`);
  input(control, 'touring');
  expect(container.querySelector('.nb-error')).toBeNull();
  expect(control.getAttribute('aria-describedby')).toBe(`${control.id}-hint`);
});

it('gates checkbox errors and exposes native required and aria-required', async () => {
  render(<Checkbox label="Bedingungen" required hint="Volltext lesen" />);
  const control = container.querySelector('input')!;
  expect(control.required).toBe(true);
  expect(control.getAttribute('aria-required')).toBe('true');
  expect(container.querySelector('.nb-error')).toBeNull();
  blur(control);
  expect(container.querySelector('.nb-error')?.textContent).toBe(
    'Bitte bestätige diesen Punkt.',
  );
  act(() => control.click());
  expect(container.querySelector('.nb-error')).toBeNull();
  expect(control.getAttribute('aria-describedby')).toBe(`${control.id}-hint`);
  await act(async () => {});
});

it('reveals all fields on form validation and notifies the form when errors change', () => {
  render(
    <>
      <Field label="Name" required />
      <SelectField label="Klasse" error="Bitte prüfen" />
      <Checkbox label="Bestätigen" required />
    </>,
  );
  const form = container.querySelector('form')!;
  const changed = vi.fn();
  form.addEventListener(REGISTRATION_ERRORS_CHANGE_EVENT, changed);
  act(() => form.dispatchEvent(new Event(REGISTRATION_VALIDATE_EVENT)));
  expect(container.querySelectorAll('.nb-error')).toHaveLength(3);
  expect(changed).toHaveBeenCalled();
  expect(
    new Set(
      [...container.querySelectorAll('input, select')].map(
        (control) => control.id,
      ),
    ).size,
  ).toBe(3);
  input(container.querySelector('input')!, 'Driver');
  expect(container.querySelectorAll('.nb-error')).toHaveLength(2);
});

it('ignores disabled native controls during form validation', () => {
  render(<Field label="Name" required disabled />);
  act(() =>
    container
      .querySelector('form')!
      .dispatchEvent(new Event(REGISTRATION_VALIDATE_EVENT)),
  );
  expect(container.querySelector('.nb-error')).toBeNull();
});

it('revalidates dependent required constraints and translates visible errors', async () => {
  render(<Field label="Name" />);
  const control = container.querySelector('input')!;
  blur(control);
  expect(container.querySelector('.nb-error')).toBeNull();
  await act(async () => render(<Field label="Name" required />));
  expect(container.querySelector('.nb-error')?.textContent).toBe(
    'Bitte fülle dieses Feld aus.',
  );
  render(<Field label="Name" required />, 'en');
  expect(container.querySelector('.nb-error')?.textContent).toBe(
    'Please fill in this field.',
  );
  await act(async () => render(<Field label="Name" required disabled />, 'en'));
  expect(container.querySelector('.nb-error')).toBeNull();
});

it('forwards native handlers, explicit IDs and select label visibility', () => {
  const onBlur = vi.fn();
  const onChange = vi.fn();
  render(
    <Checkbox
      id="consent"
      name="consent"
      label="Consent"
      onBlur={onBlur}
      onChange={onChange}
      required
    />,
  );
  const control = container.querySelector('input')!;
  expect(control.id).toBe('consent');
  expect(control.name).toBe('consent');
  act(() => {
    control.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    control.click();
  });
  expect(onBlur).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledOnce();
  render(<SelectField id="class" label="Class" labelHidden />);
  expect(container.querySelector('.nb-visually-hidden')?.textContent).toContain(
    'Class',
  );
});

it('provides all countries and preserves the selected code when locale changes', () => {
  const field = <CountryField label="Land" value="US" onChange={() => {}} />;
  render(field);
  const control = container.querySelector('select')!;
  const id = control.id;
  expect(control.options).toHaveLength(250);
  expect(
    [...control.options].slice(1, 4).map((option) => option.value),
  ).toEqual(['DE', 'AT', 'CH']);
  expect(control.options[1]?.textContent).toBe('Deutschland');
  render(field, 'en');
  expect(control.options[1]?.textContent).toBe('Germany');
  expect(control.options[0]?.textContent).toBe('Please select');
  expect(control.value).toBe('US');
  expect(control.id).toBe(id);
});
