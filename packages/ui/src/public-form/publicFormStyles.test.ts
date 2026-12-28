import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const directory = new URL('./', import.meta.url);
const sheet = (file: string) => readFileSync(new URL(file, directory), 'utf8');

it('keeps literal dimensions and colours in the scoped form tokens only', () => {
  for (const file of readdirSync(directory).filter(
    (name) => name.endsWith('.css') && name !== 'tokens.css',
  )) {
    expect(sheet(file), file).not.toMatch(
      /#[0-9a-f]{3,8}\b|\brgba?\(|-?\d+(?:\.\d+)?px/gi,
    );
  }
  expect(sheet('tokens.css')).toContain('.nb-public-form');
});

it('preserves the original order before generic hover and focus rules', () => {
  const components = readFileSync(
    new URL('../components.css', import.meta.url),
    'utf8',
  );
  expect(
    components.indexOf("@import url('./public-form/public-form.css')"),
  ).toBeLessThan(components.indexOf("@import url('./button/button.css')"));
});

it('pairs feedback copy with the original warning symbol and hides empty passive live regions', () => {
  expect(sheet('feedback.css')).toMatch(
    /nb-field-feedback\.is-error[^}]*::before\s*\{\s*content: '⚠ '/,
  );
  expect(sheet('feedback.css')).toMatch(
    /registration-validation-toast:empty\s*\{\s*display: none/,
  );
});

it('defines the scroll clearance on the ancestor that consumes it, not just inside the form', () => {
  expect(sheet('tokens.css')).toMatch(
    /:root\s*\{[^}]*--form-scroll-clearance: 140px/,
  );
  expect(sheet('controls.css')).toMatch(
    /html:has\(\.registration\)\s*\{[^}]*scroll-padding-bottom: calc\(\s*var\(--form-scroll-clearance\)/,
  );
});
