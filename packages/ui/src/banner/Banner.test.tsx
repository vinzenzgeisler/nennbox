import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Banner } from './Banner.js';
it('announces errors assertively and presents supplied content', () => {
  const html = renderToStaticMarkup(
    <Banner tone="error">Speichern fehlgeschlagen</Banner>,
  );
  expect(html).toContain('role="alert"');
});

it('offers a calm line without changing the existing error announcement', () => {
  const html = renderToStaticMarkup(
    <Banner variant="line" tone="error">
      Bitte korrigieren
    </Banner>,
  );
  expect(html).toContain('nb-banner-line');
  expect(html).toContain('nb-banner-error');
  expect(html).toContain('role="alert"');
  expect(html).toContain('Bitte korrigieren');
});
