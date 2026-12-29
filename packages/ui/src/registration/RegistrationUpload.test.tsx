import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RegistrationUpload } from './RegistrationComponents.js';

it('can hide a repeated card title while preserving labelled upload actions', () => {
  const html = renderToStaticMarkup(
    <RegistrationUpload label="Fahrerlizenz" labelHidden onSelect={() => {}} />,
  );
  expect(html).toContain('class="nb-visually-hidden">Fahrerlizenz</strong>');
  expect(html).toContain('aria-label="Fahrerlizenz: Datei wählen"');
  expect(html).toContain('aria-label="Fahrerlizenz: Foto aufnehmen"');
  expect(html).toContain('aria-labelledby=');
});

it('keeps the document title visible by default', () => {
  const html = renderToStaticMarkup(
    <RegistrationUpload label="Fahrerlizenz" />,
  );
  expect(html).toContain('>Fahrerlizenz</strong>');
  expect(html).not.toContain('nb-visually-hidden');
});
