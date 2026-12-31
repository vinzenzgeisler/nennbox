// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventLanguageFields } from './EventLanguageFields.js';
import { initialState } from './eventSetupState.js';
import type { SetupDraft } from './eventSetupApi.js';

let root: Root;
let node: HTMLDivElement;
function Harness({ initial }: { initial: SetupDraft }) {
  const [draft, setDraft] = useState(initial);
  return (
    <>
      <EventLanguageFields draft={draft} setDraft={setDraft} />
      <output>{JSON.stringify(draft.languages)}</output>
    </>
  );
}
const checkbox = (text: string) => {
  const input = [...node.querySelectorAll('label')]
    .find((label) => label.textContent === text)
    ?.querySelector('input');
  if (!input) throw new Error('Missing checkbox: ' + text);
  return input;
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});

it('defaults to DE+EN, explains the field and keeps CS/PL unavailable', async () => {
  await act(async () =>
    root.render(<Harness initial={initialState().draft} />),
  );
  expect(checkbox('Deutsch').checked).toBe(true);
  expect(checkbox('Englisch').checked).toBe(true);
  for (const label of [
    'Tschechisch · in Vorbereitung',
    'Polnisch · in Vorbereitung',
  ]) {
    expect(checkbox(label).checked).toBe(false);
    expect(checkbox(label).disabled).toBe(true);
  }
  const group = node.querySelector('fieldset')!;
  expect(group.querySelector('legend')?.textContent).toBe(
    'Angebotene Sprachen',
  );
  expect(
    document.getElementById(
      checkbox('Deutsch').getAttribute('aria-describedby')!,
    )?.textContent,
  ).toContain('Mindestens eine Sprache');
});

it('allows English-only and German-only but never removes the final selectable language', async () => {
  await act(async () =>
    root.render(<Harness initial={initialState().draft} />),
  );
  await act(async () => checkbox('Deutsch').click());
  expect(node.querySelector('output')?.textContent).toBe(
    JSON.stringify(['en']),
  );
  expect(checkbox('Englisch').disabled).toBe(true);
  await act(async () => checkbox('Englisch').click());
  expect(checkbox('Englisch').checked).toBe(true);
  await act(async () => checkbox('Deutsch').click());
  await act(async () => checkbox('Englisch').click());
  expect(checkbox('Deutsch').checked).toBe(true);
  expect(checkbox('Deutsch').disabled).toBe(true);
  expect(checkbox('Englisch').checked).toBe(false);
});

it('preserves stored preparation locales without making them selectable', async () => {
  await act(async () =>
    root.render(
      <Harness
        initial={{ ...initialState().draft, languages: ['en', 'cs', 'pl'] }}
      />,
    ),
  );
  expect(checkbox('Tschechisch · in Vorbereitung').checked).toBe(true);
  expect(checkbox('Tschechisch · in Vorbereitung').disabled).toBe(true);
  await act(async () => checkbox('Deutsch').click());
  await act(async () => checkbox('Englisch').click());
  expect(node.querySelector('output')?.textContent).toBe(
    JSON.stringify(['cs', 'pl', 'de']),
  );
  expect(checkbox('Deutsch').disabled).toBe(true);
});

it('shows DE+EN for legacy drafts without explicit configuration', async () => {
  const draft = initialState().draft;
  delete draft.languages;
  await act(async () => root.render(<Harness initial={draft} />));
  expect(checkbox('Deutsch').checked).toBe(true);
  expect(checkbox('Englisch').checked).toBe(true);
});
