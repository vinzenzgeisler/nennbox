// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { overviewGreeting } from './OverviewGreeting.js';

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
