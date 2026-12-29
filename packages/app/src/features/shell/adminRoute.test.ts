import { describe, expect, it } from 'vitest';
import { buildAdminRoute, parseAdminRoute } from './adminRoute.js';
import { validateAdminReturnTo } from '../../adminReturnTo.js';
describe('admin routes', () => {
  for (const view of [
    'overview',
    'entries',
    'payments',
    'messages',
    'tickets',
    'exports',
    'account',
    'setup',
    'workflow',
    'modules',
  ] as const) {
    it('round-trips ' + view, () => {
      const route = { eventSlug: 'bergpreis-2027', view };
      expect(parseAdminRoute(buildAdminRoute(route))?.view).toBe(view);
    });
  }
  it('round-trips detail IDs and tabs without participant data', () => {
    const route = {
      eventSlug: 'event',
      view: 'entries' as const,
      entryId: 'entry-123',
      tab: 'documents',
    };
    const url = new URL(buildAdminRoute(route), 'https://app.test');
    expect(parseAdminRoute(url.pathname, url.search)).toEqual(route);
    expect(url.search).toBe('?tab=documents');
  });
  it('handles settings subpages and rejects malformed/unknown paths', () => {
    expect(parseAdminRoute('/app/events/event/settings/team')).toEqual({
      eventSlug: 'event',
      view: 'account',
      section: 'team',
    });
    for (const path of [
      '/app/events/%/entries',
      '/app/events/a/payments/child',
      '/app/events/a/unknown',
      '/app/events/a/entries/a/b',
      '/app/events/a/entries/%2f',
    ])
      expect(parseAdminRoute(path)).toBeNull();
  });
});
describe('defensive returnTo validation', () => {
  const origin = 'https://app.test';
  it('allows same-origin app destinations only', () => {
    expect(
      validateAdminReturnTo(
        '/app/events/event/entries/123?tab=documents',
        origin,
      ),
    ).toBe('/app/events/event/entries/123?tab=documents');
    expect(
      validateAdminReturnTo(origin + '/app/events/event/settings', origin),
    ).toBe('/app/events/event/settings');
  });
  for (const path of [
    'https://evil.test/app/a',
    '//evil.test/app/a',
    '/auth/callback',
    '/application/a',
    '/app/../auth/callback',
    '/app/%2e%2e/auth/callback',
    '/app/%2f%2fevil.test',
    '/app/%5cevil',
    '/app/%00',
    '/app/%',
    'javascript:alert(1)',
    'https://user:pass@app.test/app/a',
    '/app/\\evil.test',
    null,
  ]) {
    it('rejects ' + String(path), () =>
      expect(validateAdminReturnTo(path, origin)).toBeNull(),
    );
  }
});
