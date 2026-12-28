// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@nennbox/ui';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  Field,
  RegistrationFieldsProvider,
} from '../../shared/registration-fields/index.js';
import { RegistrationTextarea } from './RegistrationTextarea.js';
import { useRegistrationFormValidation } from './useRegistrationFormValidation.js';
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
function Form({
  step = 'driver',
  locale = 'de',
}: {
  step?: string;
  locale?: 'de' | 'en';
}) {
  const ref = useRef<HTMLFormElement>(null);
  const { missingCount, validate } = useRegistrationFormValidation(
    ref,
    step,
    locale,
  );
  return (
    <RegistrationFieldsProvider locale={locale}>
      <form
        ref={ref}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          validate();
        }}
      >
        <details>
          <summary>More</summary>
          <Field id="first" label="Name" required />
        </details>
        <RegistrationTextarea id="long" label="Long answer" required />
        <Button type="submit">Continue</Button>
        <output role="status">{missingCount || ''}</output>
      </form>
    </RegistrationFieldsProvider>
  );
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Form />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function submit() {
  act(() => container.querySelector('button')!.click());
}
it('focuses the first error, opens collapsed ancestors and expires its nonmodal status', () => {
  expect(container.querySelector('[aria-invalid]')).toBeNull();
  submit();
  expect(document.activeElement?.id).toBe('first');
  expect(container.querySelector('details')?.open).toBe(true);
  expect(container.querySelector('[role=status]')?.textContent).toBe('2');
  expect(container.querySelector('[role=alert]')).toBeNull();
  act(() => vi.advanceTimersByTime(4000));
  expect(container.querySelector('[role=status]')?.textContent).toBe('');
  expect(container.querySelectorAll('[aria-invalid=true]')).toHaveLength(2);
  submit();
  expect(container.querySelector('[role=status]')?.textContent).toBe('2');
});
it('clears field errors immediately and links required long-answer errors to their control', () => {
  submit();
  const input = container.querySelector('input')!;
  const textarea = container.querySelector('textarea')!;
  expect(textarea.getAttribute('aria-describedby')).toBe('long-error');
  for (const control of [input, textarea])
    act(() => {
      control.value = 'Correct';
      control.dispatchEvent(new Event('input', { bubbles: true }));
    });
  expect(container.querySelectorAll('[aria-invalid=true]')).toHaveLength(0);
  expect(container.querySelector('[role=status]')?.textContent).toBe('');
});
it('hides obsolete feedback after moving to another logical step', () => {
  submit();
  act(() => root.render(<Form step="vehicles" />));
  expect(container.querySelector('[role=status]')?.textContent).toBe('');
  act(() => root.render(<Form step="driver" />));
  expect(container.querySelector('[role=status]')?.textContent).toBe('');
});
