import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PageHeader } from './PageHeader.js';
import { MobilePageHeader } from '../mobile-shell/MobilePageHeader.js';
it.each([PageHeader, MobilePageHeader])(
  'puts the region label ID on the primary heading (%s)',
  (Header) => {
    expect(
      renderToStaticMarkup(
        <Header title="Nennungen" titleId="admin-page-title" />,
      ),
    ).toContain('<h1 id="admin-page-title" tabindex="-1">Nennungen</h1>');
  },
);
it('renders the page title as the primary heading', () => {
  expect(renderToStaticMarkup(<PageHeader title="Nennungen" />)).toContain(
    '<h1 tabindex="-1">Nennungen</h1>',
  );
});
