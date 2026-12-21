// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import {
  collectRegistrationErrors,
  focusRegistrationError,
} from './registrationFormErrors.js';
afterEach(() => document.body.replaceChildren());
it('opens all collapsed detail ancestors before focusing the error control', () => {
  document.body.innerHTML =
    '<form><details><summary>More</summary><details><summary>Nested</summary><input id="target" required aria-label="Name"></details></details></form>';
  const form = document.querySelector('form')!;
  expect(collectRegistrationErrors(form, 'en')).toEqual([
    {
      id: 'target',
      label: 'Name',
      message: 'Please complete this field correctly.',
    },
  ]);
  focusRegistrationError('target');
  expect(
    [...document.querySelectorAll('details')].every((details) => details.open),
  ).toBe(true);
  expect(document.activeElement?.id).toBe('target');
});
it('safely ignores an error field that was removed by configuration', () => {
  expect(() => focusRegistrationError('removed')).not.toThrow();
});
