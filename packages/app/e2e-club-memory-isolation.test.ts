import { expect, it } from 'vitest';
import config from './playwright.config.js';

it('isolates club memory configuration alongside participant consent writes', () => {
  const projects = config.projects!;
  const file = '/e2e/club-memory-settings.spec.ts';
  for (const name of ['shared-data', 'destructive'])
    expect(
      (
        projects.find((project) => project.name === name)!.testMatch as RegExp
      ).test(file),
    ).toBe(false);
  const memory = projects.find(
    (project) => project.name === 'participant-memory',
  )!;
  expect((memory.testMatch as RegExp).test(file)).toBe(true);
  expect(memory.dependencies).toEqual(['destructive']);
  expect(memory.workers).toBe(1);
});
