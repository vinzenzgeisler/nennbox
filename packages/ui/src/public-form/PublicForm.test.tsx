// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Steps } from '../steps/Steps.js';
import { Field, SelectField } from '../field/Field.js';
import { Textarea } from '../textarea/Textarea.js';
import { RegistrationNotice } from '../registration/RegistrationComponents.js';
import { RegistrationCard } from '../registration/RegistrationCard.js';
import { DetailActionBar } from '../detail/DetailActionBar.js';
import { Toast } from '../toast/Toast.js';

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
const render = (node: React.ReactNode) => act(() => root.render(node));

it('shows named steps, completed checks and native progress without introducing numbers', () => {
  render(
    <Steps
      variant="progress"
      steps={['Start', 'Driver', 'Review']}
      current={1}
      label="Steps"
      completedLabel="Done"
      progressLabel="Progress"
    />,
  );
  expect(container.querySelector('nav')?.getAttribute('aria-label')).toBe(
    'Steps',
  );
  expect(container.querySelector('[aria-current]')?.textContent).toBe('Driver');
  expect(
    container.querySelector('.is-done span')?.getAttribute('aria-label'),
  ).toBe('Done');
  const progress = container.querySelector('progress')!;
  expect(progress.value).toBe(2);
  expect(progress.max).toBe(3);
  expect(container.textContent).not.toMatch(/01|02|03/);
});

it('centres the current step again when names or the current step change', () => {
  const scroll = vi.fn();
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'scrollTo',
  );
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    value: scroll,
    configurable: true,
  });
  try {
    const steps = (current: number, name: string) => (
      <Steps
        variant="progress"
        steps={['Start', name]}
        current={current}
        label="Steps"
        completedLabel="Done"
      />
    );
    render(steps(0, 'Driver'));
    render(steps(1, 'Driver'));
    render(steps(1, 'Fahrer'));
    expect(scroll).toHaveBeenCalledTimes(3);
    expect(scroll).toHaveBeenLastCalledWith({ left: 0, behavior: 'instant' });
  } finally {
    if (original)
      Object.defineProperty(HTMLElement.prototype, 'scrollTo', original);
    else delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
  }
});

it('links field feedback IDs without changing supplied hint or error copy', () => {
  for (const Control of [Field, Textarea]) {
    render(
      <Control
        id="email"
        label="Email"
        hint="Confirmation link"
        error="Please correct"
      />,
    );
    const control = container.querySelector('input, textarea')!;
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')).toBe('email-error');
    expect(container.querySelector('#email-error')?.textContent).toBe(
      'Please correct',
    );
    expect(container.querySelector('#email-hint')).toBeNull();
    render(<Control id="email" label="Email" hint="Confirmation link" />);
    expect(
      container.querySelector('input, textarea')?.hasAttribute('aria-invalid'),
    ).toBe(false);
    expect(container.querySelector('#email-hint')?.textContent).toBe(
      'Confirmation link',
    );
  }
  render(
    <>
      <SelectField
        id="class"
        label="Class"
        aria-invalid="true"
        aria-describedby="class-error"
      />
      <RegistrationNotice variant="field" tone="error" id="class-error">
        Choose a class
      </RegistrationNotice>
    </>,
  );
  expect(
    container.querySelector('select')?.getAttribute('aria-describedby'),
  ).toBe('class-error');
  expect(container.querySelector('#class-error')?.textContent).toBe(
    'Choose a class',
  );
});

it('keeps feedback live regions mounted and empty when controlled by the validation owner', () => {
  vi.useFakeTimers();
  render(
    <Toast variant="feedback" duration={0} dismissLabel="">
      Missing field
    </Toast>,
  );
  expect(
    container.querySelector('[role=status]')?.getAttribute('aria-atomic'),
  ).toBe('true');
  expect(container.querySelector('button')).toBeNull();
  act(() => vi.advanceTimersByTime(5000));
  expect(container.textContent).toBe('Missing field');
  render(
    <Toast variant="feedback" duration={0} dismissLabel="">
      {false}
    </Toast>,
  );
  expect(container.querySelector('[role=status]')?.textContent).toBe('');
});

it('automatically dismisses a timed feedback toast and clears its timer on unmount', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  render(
    <Toast
      variant="feedback"
      duration={4000}
      dismissLabel=""
      onDismiss={dismiss}
    >
      Saved
    </Toast>,
  );
  act(() => vi.advanceTimersByTime(3999));
  expect(container.textContent).toBe('Saved');
  act(() => vi.advanceTimersByTime(1));
  expect(container.textContent).toBe('');
  expect(dismiss).toHaveBeenCalledOnce();
  render(null);
  expect(vi.getTimerCount()).toBe(0);
});

it('renders a native form card, forwards its ref and activates actions for the next step', () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
  const back = vi.fn();
  const ref = React.createRef<HTMLFormElement>();
  render(
    <RegistrationCard
      variant="step"
      ref={ref}
      id="entry"
      titleId="step-title"
      title="Who drives?"
      description="Your contact details"
      onSubmit={submit}
    >
      <fieldset>
        <legend>Driver</legend>
        <Field label="Name" />
      </fieldset>
      <DetailActionBar variant="form" label="Actions">
        <button type="button" onClick={back}>
          Back
        </button>
        <button type="submit" form="entry">
          Next: Vehicle
        </button>
      </DetailActionBar>
    </RegistrationCard>,
  );
  expect(ref.current).toBe(container.querySelector('form'));
  expect(container.querySelector('form > h2')?.id).toBe('step-title');
  expect(container.querySelector('form > p')?.textContent).toBe(
    'Your contact details',
  );
  act(() =>
    container.querySelector<HTMLButtonElement>('[type=button]')!.click(),
  );
  expect(back).toHaveBeenCalledOnce();
  act(() =>
    container.querySelector<HTMLButtonElement>('[type=submit]')!.click(),
  );
  expect(submit).toHaveBeenCalledOnce();
});

it('renders named summary cards and hidden review sections with their action after content', () => {
  render(
    <>
      <RegistrationCard
        variant="summary"
        title="Your entry"
        aria-label="Your entry"
      >
        <dl>
          <dt>Fee</dt>
          <dd>90 €</dd>
        </dl>
      </RegistrationCard>
      <RegistrationCard
        variant="review"
        title="Driver"
        hidden
        action={<button>Edit</button>}
      >
        <strong>Paul</strong>
      </RegistrationCard>
    </>,
  );
  expect(container.querySelector('aside')?.getAttribute('aria-label')).toBe(
    'Your entry',
  );
  expect(container.querySelector('aside > h3')?.textContent).toBe('Your entry');
  expect(container.querySelector('section')?.hidden).toBe(true);
  expect(
    container.querySelector('section')?.lastElementChild?.textContent,
  ).toBe('Edit');
});
