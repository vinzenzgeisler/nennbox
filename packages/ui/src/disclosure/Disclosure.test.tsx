import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Disclosure } from './Disclosure.js';
it('uses the native disclosure element with a visible summary', () => {
  expect(
    renderToStaticMarkup(<Disclosure label="Mehr">Details</Disclosure>),
  ).toContain('<summary>Mehr</summary>');
});
it('draws one separator between neighbouring disclosures', () => {
  const css = readFileSync(
    new URL('./disclosure.css', import.meta.url),
    'utf8',
  );
  expect(css).toMatch(/\.nb-disclosure \+ \.nb-disclosure \{\s*border-top: 0;/);
});
