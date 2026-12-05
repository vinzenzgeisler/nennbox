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

describe('participant memory retention configuration', () => {
  it('uses the documented defaults without warnings', () => {
    const config = loadConfig(base);
    expect(config.PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS).toBe(730);
    expect(config.PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS).toBe(365);
    expect(config.PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS).toBe(1095);
    expect(config.configWarnings).toEqual([]);
  });

  it('clamps values below the minimum (and above the maximum) with a warning instead of refusing to start', () => {
    const config = loadConfig({
      ...base,
      PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS: '30',
      PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS: '90',
      PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS: '5000',
    });
    expect(config.PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS).toBe(365);
    expect(config.PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS).toBe(365);
    expect(config.PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS).toBe(1095);
    expect(config.configWarnings).toHaveLength(3);
    expect(config.configWarnings.join('\n')).toContain(
      'PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS=30',
    );
  });

  it('still rejects values that are not numbers', () => {
    expect(() =>
      loadConfig({ ...base, PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS: 'abc' }),
    ).toThrow(/PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS/);
  });
});
