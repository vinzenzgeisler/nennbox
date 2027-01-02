// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OverviewGreeting, overviewGreeting } from './OverviewGreeting.js';

describe('overview greeting', () => {
  it.each([
    ['Vinzenz Geisler', 'de', 'Hallo Vinzenz'],
    ['  Anna   Admin ', 'en', 'Hello Anna'],
    ['', 'de', 'Hallo'],
    [undefined, 'en', 'Hello'],
    ['admin@example.test', 'de', 'Hallo'],
    ['Angemeldet', 'de', 'Hallo'],
  ] as const)('greets %s using %s', (name, locale, expected) => {
    expect(overviewGreeting(name, locale)).toBe(expected);
  });
});

it('keeps the greeting on the phone as an in-flow line, not the desktop corner', () => {
  const phone = renderToStaticMarkup(
    <OverviewGreeting name="Anna Admin" line />,
  );
  expect(phone).toContain('class="nb-overview-greeting-line"');
  expect(phone).toContain('Anna');
  expect(renderToStaticMarkup(<OverviewGreeting name="Anna" />)).toContain(
    'class="nb-overview-greeting"',
  );
});
