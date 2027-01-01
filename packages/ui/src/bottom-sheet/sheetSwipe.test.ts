// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { lockBodyScroll } from './scrollLock.js';
import { sheetOffset, shouldCloseSheet } from './sheetSwipe.js';

afterEach(() => {
  document.body.removeAttribute('style');
});

it('closes past the distance threshold or on a fast flick only', () => {
  expect(shouldCloseSheet(40, 0.1)).toBe(false);
  expect(shouldCloseSheet(96, 0)).toBe(true);
  expect(shouldCloseSheet(40, 0.8)).toBe(true);
  expect(shouldCloseSheet(10, 2)).toBe(false);
  expect(shouldCloseSheet(0, 0)).toBe(false);
});

it('follows downward drags 1:1 and dampens upward pulls', () => {
  expect(sheetOffset(50)).toBe(50);
  expect(sheetOffset(-100)).toBe(-15);
});

it('locks body scroll reference-counted and restores styles', () => {
  document.body.style.overflow = 'auto';
  const a = lockBodyScroll();
  const b = lockBodyScroll();
  expect(document.body.style.position).toBe('fixed');
  expect(document.body.style.overflow).toBe('hidden');
  a();
  a();
  expect(document.body.style.position).toBe('fixed');
  b();
  expect(document.body.style.position).toBe('');
  expect(document.body.style.overflow).toBe('auto');
});
