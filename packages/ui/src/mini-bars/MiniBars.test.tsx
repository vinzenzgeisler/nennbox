import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { MiniBars } from './MiniBars.js';

it('names the figures for assistive technology and scales bars to the peak', () => {
  const html = renderToStaticMarkup(
    <MiniBars
      label="Eingang"
      summary="6 Nennungen in 3 Tagen"
      days={[
        { label: '1.', value: 0 },
        { label: '2.', value: 2 },
        { label: '3.', value: 4 },
      ]}
    />,
  );
  expect(html).toContain('role="img"');
  expect(html).toContain('aria-label="Eingang: 6 Nennungen in 3 Tagen"');
  expect(html).toContain('--nb-minibar:100%');
  expect(html).toContain('--nb-minibar:50%');
  expect(html).toContain('is-empty');
});

it('does not divide by zero when nothing came in', () => {
  const html = renderToStaticMarkup(
    <MiniBars
      label="Eingang"
      summary="keine"
      days={[{ label: '1.', value: 0 }]}
    />,
  );
  expect(html).toContain('--nb-minibar:0%');
});
