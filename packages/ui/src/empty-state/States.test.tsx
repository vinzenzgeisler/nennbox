import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Skeleton } from './Skeleton.js';
import { ErrorPage } from './ErrorPage.js';
import { AppEmptyState } from '../app-primitives/AppView.js';

it('announces loading once and hides static placeholders from assistive technology', () => {
  const html = renderToStaticMarkup(
    <Skeleton label="Nennungen werden geladen" rows={4} />,
  );
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('aria-hidden="true"');
  expect(html.match(/class="nb-skeleton-row"/g)).toHaveLength(4);
  expect(html).not.toContain('Keine Nennungen');
});
it('provides form-shaped loading and a localized accessible label', () => {
  const html = renderToStaticMarkup(
    <Skeleton label="Loading form" layout="form" />,
  );
  expect(html).toContain('nb-skeleton-form');
  expect(html).toContain('aria-label="Loading form"');
});
it('renders a contextual error with status code and a working host action', () => {
  const html = renderToStaticMarkup(
    <ErrorPage
      code="403"
      title="Kein Zugriff"
      description="Bitte nutze den passenden Zugang."
      action={<a href="/app">Zugang öffnen</a>}
    />,
  );
  expect(html).toContain('role="alert"');
  expect(html).toContain('<h2>Kein Zugriff</h2>');
  expect(html).toContain('403');
  expect(html).toContain('href="/app"');
});
it('extends the existing administrative empty state with an optional next action', () => {
  const html = renderToStaticMarkup(
    <AppEmptyState
      title="Keine Nennungen"
      description="Noch keine Nennungen eingegangen."
      action={<a href="/">Nennformular öffnen</a>}
    />,
  );
  expect(html).toContain('Nennformular öffnen');
  expect(html).toContain('nb-app-empty');
});
