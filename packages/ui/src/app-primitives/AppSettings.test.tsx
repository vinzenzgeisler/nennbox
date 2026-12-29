// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppSettingsLayout,
  AppSettingsNav,
  AppPreviewCard,
  AppSettingsList,
  AppSettingsCard,
  AppSettingsEditor,
  AppSettingsFields,
} from './AppSettings.js';
import { SegmentedControl } from '../segmented-control/SegmentedControl.js';
import { AppTextInput, AppTextarea, AppSection } from './AppView.js';

it('keeps editor controls and the named live preview in separate responsive columns', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn();
  act(() =>
    root.render(
      <AppSettingsEditor
        preview={<AppPreviewCard>Öffentliche Felder</AppPreviewCard>}
        secondary={<p>Weitere Feldmodi</p>}
      >
        <AppSettingsFields appearance="card">
          <AppTextInput label="Telefon" onChange={changed} />
          <AppTextInput label="Land" />
        </AppSettingsFields>
      </AppSettingsEditor>,
    ),
  );
  expect(
    host.querySelector('.nb-app-settings-editor-columns > .nb-app-stack input'),
  ).not.toBeNull();
  expect(host.querySelectorAll('.nb-app-settings-fields > label')).toHaveLength(
    2,
  );
  expect(host.querySelector('aside')?.getAttribute('aria-label')).toBe(
    'Live-Vorschau',
  );
  expect(host.querySelector('aside')?.textContent).toBe('Öffentliche Felder');
  expect(host.querySelector('input')?.disabled).toBe(false);
  expect(host.querySelector('.nb-app-settings-fields')?.className).toContain(
    'nb-app-section-card',
  );
  expect(
    host.querySelector('aside + .nb-app-settings-editor-secondary')
      ?.textContent,
  ).toBe('Weitere Feldmodi');
  act(() => root.unmount());
});

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());

describe('settings patterns', () => {
  it('names navigation, exposes the active section and selects without navigation', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const selected: string[] = [];
    act(() =>
      root.render(
        <AppSettingsLayout
          navigation={
            <AppSettingsNav
              items={[
                { id: 'event', label: 'Veranstaltung' },
                { id: 'terms', label: 'Teilnahmebedingungen' },
              ]}
              activeId="terms"
              onSelect={(id) => selected.push(id)}
            />
          }
          aside={<AppPreviewCard>Vorschau</AppPreviewCard>}
        >
          <p>Formular</p>
        </AppSettingsLayout>,
      ),
    );
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe(
      'Abschnittsnavigation',
    );
    expect(host.querySelector('a[aria-current="true"]')?.textContent).toBe(
      'Teilnahmebedingungen',
    );
    act(() => host.querySelector('a')!.click());
    expect(selected).toEqual(['event']);
    expect(host.querySelector('aside')?.getAttribute('aria-label')).toBe(
      'Hilfe und Vorschau',
    );
    act(() => root.unmount());
  });
  it('unfolds sub-items below the active item inside the same menu (#417)', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const selected: string[] = [];
    act(() =>
      root.render(
        <AppSettingsNav
          items={[
            {
              id: 'setup',
              label: 'Eckdaten',
              children: [
                { id: 'classes', label: 'Klassen' },
                { id: 'terms', label: 'Bedingungen' },
              ],
            },
            { id: 'form', label: 'Formular' },
          ]}
          activeId="classes"
          onSelect={(id) => selected.push(id)}
        />,
      ),
    );
    expect(host.querySelectorAll('nav')).toHaveLength(1);
    const links = (host: HTMLElement) =>
      [...host.querySelectorAll('a[aria-current="true"]')].map(
        (link) => link.textContent,
      );
    // Parent and active sub-item are both marked.
    expect(links(host)).toEqual(['Eckdaten', 'Klassen']);
    const toggle = host.querySelector<HTMLButtonElement>('button')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[inert]')).toBeNull();
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(
      host.querySelector('.nb-app-settings-sub')?.hasAttribute('inert'),
    ).toBe(true);
    act(() => toggle.click());
    act(() =>
      [...host.querySelectorAll('a')]
        .find((link) => link.textContent === 'Bedingungen')!
        .click(),
    );
    expect(selected).toEqual(['terms']);
    // Arrow keys walk the visible links and stay inside the menu.
    const first = host.querySelector<HTMLAnchorElement>('a')!;
    first.focus();
    act(() => {
      first.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      );
    });
    expect(document.activeElement?.textContent).toBe('Klassen');
    act(() => {
      first.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    // No hard-coded copy: the toggle is named like its item, aria-expanded carries the state.
    expect(toggle.getAttribute('aria-label')).toBe('Eckdaten');
    // Selecting the active parent again unfolds its group.
    act(() => first.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    act(() => root.unmount());
    host.remove();
  });
  it('keeps hints as descriptions instead of changing field names', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <>
          <AppTextInput
            label="Beginn"
            type="date"
            min="2027-01-01"
            hint="Wähle den ersten Tag."
            required
          />
          <AppTextarea label="Anreise" hint="Beschreibe den Weg." />
        </>,
      ),
    );
    for (const field of host.querySelectorAll('input,textarea')) {
      expect(field.getAttribute('aria-label')).toBeTruthy();
      expect(
        host.querySelector(`[id="${field.getAttribute('aria-describedby')}"]`)
          ?.textContent,
      ).toBeTruthy();
    }
    expect(host.querySelector('input')?.min).toBe('2027-01-01');
    expect(host.querySelector('input')?.required).toBe(true);
    act(() => root.unmount());
  });
});

it('preserves native radio selection and disabled states in the opt-in app variant', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const changes: string[] = [];
  act(() =>
    root.render(
      <>
        <SegmentedControl
          appearance="app"
          label="Telefon"
          value="optional"
          options={[
            { value: 'optional', label: 'Freiwillig' },
            { value: 'required', label: 'Pflicht' },
          ]}
          onChange={(value) => changes.push(value)}
        />
        <SegmentedControl
          label="Öffentlich"
          value="optional"
          options={[{ value: 'optional', label: 'Freiwillig' }]}
          disabled
          onChange={() => undefined}
        />
      </>,
    ),
  );
  expect(host.querySelector('[role="radiogroup"]')?.className).toBe(
    'nb-app-radio-segmented',
  );
  act(() => host.querySelectorAll('input')[1]!.click());
  expect(changes).toEqual(['required']);
  expect(host.querySelectorAll('input')[2]?.disabled).toBe(true);
  expect(host.querySelectorAll('[role="radiogroup"]')[1]?.className).toBe(
    'nb-segmented',
  );
  act(() => root.unmount());
});

it('groups setting destinations with descriptions, status and working actions', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const selected: string[] = [];
  act(() =>
    root.render(
      <AppSettingsList>
        <AppSettingsCard
          title="Formular"
          description="Angaben festlegen"
          status={<span>Eingerichtet</span>}
          onClick={() => selected.push('form')}
        />
        <AppSettingsCard
          title="Zahlungsarten"
          description="Zahlungswege anbieten"
          onClick={() => selected.push('payments')}
        />
      </AppSettingsList>,
    ),
  );
  expect(host.querySelectorAll('.nb-app-settings-list button')).toHaveLength(2);
  expect(host.textContent).toContain('Angaben festlegen');
  expect(host.textContent).toContain('Eingerichtet');
  expect(host.querySelector('[aria-hidden="true"]')?.textContent).toBe('›');
  act(() => host.querySelectorAll('button')[1]!.click());
  expect(selected).toEqual(['payments']);
  act(() => root.unmount());
});

it('opts a section into a named card with status without changing plain sections', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <>
        <AppSection
          title="Überweisung"
          appearance="card"
          status={<span>Aktiv</span>}
          description="Bankdaten verwenden"
        >
          Inhalt
        </AppSection>
        <AppSection title="Andere Einstellungen">Weitere Felder</AppSection>
      </>,
    ),
  );
  expect(host.querySelectorAll('.nb-app-section-card')).toHaveLength(1);
  const card = host.querySelector('section')!;
  expect(
    host.querySelector('#' + card.getAttribute('aria-labelledby'))?.textContent,
  ).toBe('Überweisung');
  expect(card.querySelector('.nb-app-section-status')?.textContent).toBe(
    'Aktiv',
  );
  expect(card.textContent).toContain('Bankdaten verwenden');
  act(() => root.unmount());
});
