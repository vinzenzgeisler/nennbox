import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = {
  DEPLOYMENT_MODE: 'community',
  DATABASE_URL: 'postgres://localhost/nennbox',
  COMMUNITY_ORGANIZATION_SLUG: 'club',
  COMMUNITY_ORGANIZATION_NAME: 'Club',
  COMMUNITY_ORGANIZATION_TIMEZONE: 'UTC',
  COMMUNITY_ORGANIZATION_LOCALE: 'en',
};

describe('setup token configuration matches the browser contract', () => {
  it('leaves an unset token available for generation at startup', () => {
    expect(loadConfig(base).SETUP_TOKEN).toBeUndefined();
  });

  it.each([32, 200])('preserves a %i-character URL-safe token', (length) => {
    const token = 'aZ09_-'.repeat(34).slice(0, length);
    expect(loadConfig({ ...base, SETUP_TOKEN: token }).SETUP_TOKEN).toBe(token);
  });

  it.each([
    ['empty', ''],
    ['short', 'S'.repeat(31)],
    ['overlong', 'S'.repeat(201)],
    ['punctuation', 'S'.repeat(32) + '+/='],
    ['space', 'S'.repeat(32) + ' '],
    ['newline', 'S'.repeat(32) + '\n'],
    ['non-ASCII', 'S'.repeat(32) + 'ä'],
  ])('rejects %s tokens without exposing their value', (_label, token) => {
    expect(() => loadConfig({ ...base, SETUP_TOKEN: token })).toThrow(
      new Error('Invalid configuration variables: SETUP_TOKEN'),
    );
  });
});
