import { expect, it } from 'vitest';
import config from './playwright.config.js';

it('runs organization-wide memory writes only after the shared and destructive projects', () => {
  const projects = config.projects!;
  const shared = projects.find((project) => project.name === 'shared-data')!;
  const destructive = projects.find(
    (project) => project.name === 'destructive',
  )!;
  const memory = projects.find(
    (project) => project.name === 'participant-memory',
  )!;
  const file = '/e2e/participant-memory.spec.ts';
  expect((shared.testMatch as RegExp).test(file)).toBe(false);
  expect((destructive.testMatch as RegExp).test(file)).toBe(false);
  expect((memory.testMatch as RegExp).test(file)).toBe(true);
  expect(memory.dependencies).toEqual(['destructive']);
  expect(destructive.dependencies).toEqual(['shared-data']);
  expect(memory.workers).toBe(1);
});
