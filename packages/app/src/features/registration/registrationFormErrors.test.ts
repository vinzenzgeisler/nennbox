// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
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
it('scrolls the complete field and inline error after focusing without native scrolling', () => {
  document.body.innerHTML =
    '<div class="registration-field"><input id="target" aria-describedby="target-error"><small id="target-error">Error</small></div>';
  const field = document.querySelector<HTMLElement>('.registration-field')!;
  const input = document.querySelector('input')!;
  const scrollIntoView = vi.fn();
  field.scrollIntoView = scrollIntoView;
  const focus = vi.spyOn(input, 'focus');
  focusRegistrationError('target');
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(document.activeElement).toBe(input);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
});
