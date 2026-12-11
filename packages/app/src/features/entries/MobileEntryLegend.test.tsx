import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { MobileEntryLegend } from './MobileEntryLegend.js';

it('explains every symbol of the phone list in a collapsed disclosure', () => {
  const html = renderToStaticMarkup(<MobileEntryLegend />);
  expect(html).toContain('<summary>Symbole erklären</summary>');
  expect(html).not.toContain(' open');
  for (const text of [
    'Zahlung fehlt',
    'Unterlagen fehlen',
    'Haftverzicht fehlt',
    'Warnung zur Nennung',
  ])
    expect(html).toContain(text);
});
