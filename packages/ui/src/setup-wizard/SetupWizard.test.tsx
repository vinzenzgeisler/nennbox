// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SetupWizard, SetupDeviceHint } from './SetupWizard.js';
import { TextInput } from '../text-input/TextInput.js';
import { Textarea } from '../textarea/Textarea.js';
import { Button } from '../button/Button.js';
import { OnboardingField } from '../onboarding/OnboardingFields.js';

const props = {
  title: 'Einrichten',
  steps: ['Zugang', 'Verein', 'E-Mail', 'Prüfen'],
  current: 1,
  label: 'Schritte',
  completedLabel: 'erledigt',
  progressLabel: 'Fortschritt',
};
describe('SetupWizard', () => {
  it('uses named horizontal steps, completion checks and native progress without numbering', () => {
    const markup = renderToStaticMarkup(
      <SetupWizard {...props}>
        <p>Vereinsdaten</p>
      </SetupWizard>,
    );
    const node = document.createElement('div');
    node.innerHTML = markup;
    expect(node.querySelector('li[aria-current=step]')?.textContent).toBe(
      'Verein',
    );
    expect(
      node.querySelector('[data-done] [role=img]')?.getAttribute('aria-label'),
    ).toBe('erledigt');
    expect(node.querySelector('progress')?.getAttribute('value')).toBe('2');
    expect(node.querySelector('progress')?.getAttribute('max')).toBe('4');
    expect(node.querySelector('nav')?.textContent).toBe(
      '✓ZugangVereinE-MailPrüfen',
    );
    expect(node.querySelector('.nb-app-section')).not.toBeNull();
    expect(node.querySelector('nav button')).toBeNull();
  });

  it('allows only completed steps to be selected', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const onSelect = vi.fn();
    const node = document.createElement('div');
    const root = createRoot(node);
    try {
      await act(async () =>
        root.render(
          <SetupWizard {...props} onSelect={onSelect}>
            <p>Verein</p>
          </SetupWizard>,
        ),
      );
      expect(node.querySelectorAll('nav button')).toHaveLength(1);
      await act(async () =>
        node
          .querySelector('nav button')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      );
      expect(onSelect).toHaveBeenCalledWith(0);
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('adapts existing functional fields and buttons only inside the wizard and retains errors', () => {
    const markup = renderToStaticMarkup(
      <>
        <TextInput label="Außerhalb" />
        <Button>Außen</Button>
        <SetupWizard {...props}>
          <TextInput label="Verein" error="Bitte ausfüllen" />
          <OnboardingField label="Name" required />
          <Textarea label="Anschrift" />
          <Button type="submit">Weiter</Button>
        </SetupWizard>
      </>,
    );
    const node = document.createElement('div');
    node.innerHTML = markup;
    expect(node.querySelector(':scope > label')?.className).toBe(
      'nb-text-input',
    );
    expect(node.querySelector(':scope > button')?.className).toContain(
      'nb-button',
    );
    expect(
      node.querySelectorAll('.nb-setup-wizard .nb-app-input'),
    ).toHaveLength(3);
    const invalid = node.querySelector('[aria-invalid=true]')!;
    expect(
      node.querySelector(`[id="${invalid.getAttribute('aria-describedby')}"]`)
        ?.textContent,
    ).toBe('Bitte ausfüllen');
    expect(
      node.querySelector('.nb-setup-wizard button[type=submit]')?.className,
    ).toContain('nb-app-btn-primary');
    expect(node.querySelector('.nb-button-signal')).not.toBeNull();
    expect(node.querySelector('.nb-setup-wizard .nb-button-signal')).toBeNull();
  });
});

it('provides a reusable device hint card without inventing actions', () => {
  const markup = renderToStaticMarkup(
    <SetupDeviceHint title="Am Computer einrichten">
      <p>Nur ein Hinweis.</p>
    </SetupDeviceHint>,
  );
  const host = document.createElement('div');
  host.innerHTML = markup;
  expect(host.querySelector('h1')?.textContent).toBe('Am Computer einrichten');
  expect(host.querySelector('.nb-app-section')).not.toBeNull();
  expect(host.querySelector('button')).toBeNull();
  expect(host.querySelector('nav')).toBeNull();
});
