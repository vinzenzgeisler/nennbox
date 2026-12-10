import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DetailActionBar } from './DetailActionBar.js';

const css = readFileSync(
  new URL('./detail-action-bar.css', import.meta.url),
  'utf8',
);

it('is a labelled landmark holding the buttons', () => {
  const html = renderToStaticMarkup(
    <DetailActionBar label="Aktionen">
      <button type="button">Zulassen</button>
    </DetailActionBar>,
  );
  expect(html).toContain('aria-label="Aktionen"');
  expect(html).toContain('Zulassen');
});

// jsdom has no layout; the stylesheet contract keeps the bar in the thumb zone.
it('sits above the bottom navigation, below the modal layers, and reserves its own height', () => {
  expect(css).toMatch(/position:\s*fixed/);
  expect(css).toMatch(/bottom:\s*var\(--mobile-nav-clearance/);
  expect(css).toMatch(/z-index:\s*var\(--layer-sheet\)/);
  expect(css).toMatch(
    /body:has\(\.nb-detail-action-bar\)\s*\{\s*padding-bottom:\s*72px/,
  );
});

it('keeps touch targets at least 44 px high', () => {
  const height = Number(/> \*\s*\{[^}]*height:\s*(\d+)px/.exec(css)?.[1]);
  expect(height).toBeGreaterThanOrEqual(44);
});
