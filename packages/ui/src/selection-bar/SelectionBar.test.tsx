import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { SelectionBar } from './SelectionBar.js';
it('renders supplied selection labels without baking in locale strings', () => {
  const html = renderToStaticMarkup(
    <SelectionBar
      label="Auswahl"
      summary="2 markiert"
      actionLabel="Bestätigen"
      clearLabel="Leeren"
      onClear={vi.fn()}
    />,
  );
  expect(html).toContain('2 markiert');
  expect(html).toContain('Bestätigen');
});

it('is styled by selection-bar.css alone; legacy shared.css must not repaint it light', () => {
  const shared = readFileSync(
    new URL('../shared.css', import.meta.url),
    'utf8',
  );
  const rules = [...shared.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].filter((match) =>
    /\.nb-selection(?![\w-])/.test(match[1]!),
  );
  for (const [, selector, body] of rules)
    expect(body, selector).not.toMatch(
      /background|position|border|box-shadow|color:/,
    );
});

it('renders further bulk actions and works without a main action', () => {
  const html = renderToStaticMarkup(
    <SelectionBar
      label="Auswahl"
      summary="2 markiert"
      clearLabel="Leeren"
      extraActions={[
        { label: 'Haftverzicht erhalten (2 von 2)', onClick: vi.fn() },
      ]}
    />,
  );
  expect(html).toContain('Haftverzicht erhalten (2 von 2)');
  expect(html.match(/<button/g)).toHaveLength(2);
});
