// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AdminModules } from './AdminModules.js';

it.each([
  ['de', ['Geltungsbereich', 'Module filtern']],
  ['en', ['Scope', 'Filter modules']],
] as const)(
  'groups module scope and filters into shared cards in %s',
  (locale, headings) => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<AdminModules locale={locale} />);
    expect(host.querySelector('.nb-app-view')).not.toBeNull();
    expect(
      [...host.querySelectorAll('.nb-app-section-card h2')].map(
        (heading) => heading.textContent,
      ),
    ).toEqual(headings);
    expect(host.querySelector('input[type="search"]')).not.toBeNull();
    expect(host.querySelector('select')).not.toBeNull();
  },
);
