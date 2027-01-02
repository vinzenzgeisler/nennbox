// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { EventLegalReadinessHint } from './EventLegalReadinessHint.js';
import { initialState } from './eventSetupState.js';
import type { SetupConsent, SetupDraft } from './eventSetupApi.js';
const host = document.createElement('div');
const root = createRoot(host);
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
afterEach(async () => {
  await act(async () => root.render(null));
  vi.clearAllMocks();
});
const term = (
  language: SetupConsent['language'],
  key = 'participation',
): SetupConsent => ({
  key,
  language,
  text: 'Original ' + language,
  version: '1',
  hash: 'a'.repeat(64),
  required: true,
});
const draft = (patch: Partial<SetupDraft> = {}): SetupDraft => ({
  ...initialState().draft,
  id: 'event-109h',
  consentTerms: [term('de')],
  ...patch,
});
it('names the missing offered language next to the field and goes directly to the consent editor', async () => {
  const navigate = vi.fn();
  await act(async () =>
    root.render(
      <EventLegalReadinessHint draft={draft()} onNavigate={navigate} />,
    ),
  );
  expect(host.textContent).toContain('Für Englisch fehlen');
  expect(host.textContent).not.toContain('Für Deutsch');
  await act(async () => host.querySelector('button')!.click());
  expect(navigate).toHaveBeenCalledWith(
    'account:registration:Teilnahmebedingungen%20und%20Einwilligungen',
    'event-109h',
  );
});
it('does not warn for complete legacy DE/EN or single-language events', async () => {
  for (const languages of [['de', 'en'], ['de'], ['en']] as const) {
    await act(async () =>
      root.render(
        <EventLegalReadinessHint
          draft={draft({
            languages: [...languages],
            consentTerms: [term('de'), term('en')],
          })}
        />,
      ),
    );
    expect(host.textContent).toBe('');
  }
});
it('checks each required key without treating optional texts as missing translations', async () => {
  await act(async () =>
    root.render(
      <EventLegalReadinessHint
        draft={draft({
          consentTerms: [term('de'), term('en'), term('de', 'privacy')],
        })}
      />,
    ),
  );
  expect(host.textContent).toContain('Für Englisch fehlen');
  await act(async () =>
    root.render(
      <EventLegalReadinessHint
        draft={draft({
          consentTerms: [
            term('de'),
            term('en'),
            { ...term('de', 'media'), required: false },
          ],
        })}
      />,
    ),
  );
  expect(host.textContent).toBe('');
});
it('shows prepared CS/PL as missing, never copies a DE/EN text', async () => {
  await act(async () =>
    root.render(
      <EventLegalReadinessHint
        draft={draft({
          languages: ['cs', 'pl'],
          consentTerms: [term('de'), term('en')],
        })}
      />,
    ),
  );
  expect(host.textContent).toContain('Für Tschechisch, Polnisch fehlen');
});
it('links new events to the German source field and explains when more languages can be authored', async () => {
  await act(async () =>
    root.render(
      <EventLegalReadinessHint
        draft={{ ...initialState().draft, terms: 'Regeln' }}
        termsAnchor="#event-setup-terms"
      />,
    ),
  );
  expect(host.textContent).toContain('Für Englisch fehlen');
  expect(host.querySelector('a')?.getAttribute('href')).toBe(
    '#event-setup-terms',
  );
  expect(host.textContent).toContain('nach dem Speichern');
});

it('does not expose a dead source-field link in the creation wizard', async () => {
  await act(async () =>
    root.render(<EventLegalReadinessHint draft={initialState().draft} />),
  );
  expect(host.querySelector('a')).toBeNull();
  expect(host.textContent).toContain('nach dem Speichern');
});

it('retains the known German source after first save, but never overrides a loaded empty consent list', async () => {
  const saved = {
    ...initialState().draft,
    id: 'just-saved-109h',
    terms: 'Regeln',
  };
  await act(async () => root.render(<EventLegalReadinessHint draft={saved} />));
  expect(host.textContent).toContain('Für Englisch fehlen');
  expect(host.textContent).not.toContain('Für Deutsch');
  await act(async () =>
    root.render(
      <EventLegalReadinessHint draft={{ ...saved, consentTerms: [] }} />,
    ),
  );
  expect(host.textContent).toContain('Für Deutsch, Englisch fehlen');
});

it('retains other authored locales when a new draft adds its German source', async () => {
  await act(async () =>
    root.render(
      <EventLegalReadinessHint
        draft={{
          ...initialState().draft,
          terms: 'Regeln',
          consentTerms: [term('en')],
        }}
      />,
    ),
  );
  expect(host.textContent).toBe('');
});
