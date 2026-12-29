import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ButtonLink } from './ButtonLink.js';
it('renders a real link with the button classes and no signal square', () => {
  const html = renderToStaticMarkup(
    <ButtonLink href="/">Zur Übersicht</ButtonLink>,
  );
  expect(html).toContain('<a ');
  expect(html).toContain('href="/"');
  expect(html).toContain('nb-button nb-primary nb-size-40');
  expect(html).not.toContain('nb-button-signal');
});
it('supports the secondary variant', () => {
  expect(
    renderToStaticMarkup(
      <ButtonLink href="/" variant="secondary">
        Zurück
      </ButtonLink>,
    ),
  ).toContain('nb-secondary');
});
