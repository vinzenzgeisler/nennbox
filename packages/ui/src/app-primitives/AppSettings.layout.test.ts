import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('wraps long content action labels without changing shell button rules', () => {
  const css = readFileSync(new URL('./app-view.css', import.meta.url), 'utf8');
  const rule = css.match(
    /\.nb-app-view \.nb-app-actions \.nb-app-btn \{([^}]+)\}/,
  )?.[1];
  expect(rule).toBeDefined();
  for (const declaration of [
    'max-width: 100%',
    'min-width: 0',
    'height: auto',
    'white-space: normal',
    'overflow-wrap: anywhere',
  ])
    expect(rule).toContain(declaration);
});
