// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scrollToSection } from './scrollToSection.js';

let container: HTMLElement;
let section: HTMLElement;
const rect = (top: number) => ({ top }) as DOMRect;
const reduced = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches }));

beforeEach(() => {
  container = document.createElement('main');
  container.className = 'nb-admin-workspace-main';
  section = document.createElement('section');
  section.id = 'event-setup-classes';
  container.append(section);
  document.body.append(container);
  container.scrollTo = vi.fn() as unknown as typeof container.scrollTo;
  container.getBoundingClientRect = () => rect(100);
  container.scrollTop = 50;
  section.getBoundingClientRect = () => rect(700);
  section.scrollIntoView = vi.fn();
  reduced(false);
});
afterEach(() => {
  container.remove();
  vi.unstubAllGlobals();
});

it('scrolls only the content container to the section, smoothly, with a margin', () => {
  scrollToSection('event-setup-classes');
  expect(container.scrollTo).toHaveBeenCalledWith({
    top: 700 - 100 + 50 - 16,
    behavior: 'smooth',
  });
  expect(section.scrollIntoView).not.toHaveBeenCalled();
});

it('jumps instead of animating with reduced motion', () => {
  reduced(true);
  scrollToSection('event-setup-classes');
  expect(container.scrollTo).toHaveBeenCalledWith(
    expect.objectContaining({ behavior: 'auto' }),
  );
});

it('scrolls back to the top without an id and never above the top', () => {
  scrollToSection(undefined);
  expect(container.scrollTo).toHaveBeenCalledWith(
    expect.objectContaining({ top: 0 }),
  );
  section.getBoundingClientRect = () => rect(0);
  container.scrollTop = 0;
  scrollToSection('event-setup-classes');
  expect(container.scrollTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ top: 0 }),
  );
});

it('falls back to scrollIntoView when there is no content container', () => {
  container.className = '';
  scrollToSection('event-setup-classes');
  expect(section.scrollIntoView).toHaveBeenCalled();
});
