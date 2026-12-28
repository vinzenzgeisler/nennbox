import { describe, expect, it } from 'vitest';
import { countCss, compare, collect } from './css-ratchet.mjs';

describe('CSS ratchet', () => {
  it('counts physical lines without a phantom trailing line', () => {
    expect(countCss('').lines).toBe(0);
    expect(countCss('a\n\nb\n').lines).toBe(3);
    expect(countCss('a\r\nb').lines).toBe(2);
  });
  it('ignores comments and quoted content, accepts all CSS hex lengths', () => {
    const result = countCss(
      '/* #abc rgb(1 2 3) 20px */ a { content: "#fff 9px"; color: #abcd; background: #12345678; border-color: #123456; fill: #abc; }',
    );
    expect(result.hex).toBe(4);
    expect(result.px).toBe(0);
    expect(result.colorFunctions).toBe(0);
  });
  it('ignores nested var fallbacks but counts functions in other functions', () => {
    expect(
      countCss(
        'a { color: var(--x, rgb(1, 2, 3)); background: linear-gradient(hsl(0 0% 0%), rgba(1,2,3,.5)); fill: HSL(0 0% 0%); stroke: var(--y, var(--z, hsla(0,0%,0%,1))); }',
      ).colorFunctions,
    ).toBe(3);
  });
  it('excludes token definitions, zero and absolute one-pixel hairlines', () => {
    expect(
      countCss(
        ':root { --size: 24px; --other: calc(10px + 20px) } a { margin: 0px 1px -1px 2px .5px -3.5px; width: var(--width, 5px); }',
      ).px,
    ).toBe(4);
  });
  it('reports increases and decreases independently per metric', () => {
    const totals = countCss('a {}');
    expect(
      compare({ totals: { ...totals, lines: 2, hex: 1 } }, { totals }),
    ).toEqual(
      expect.arrayContaining([
        { key: 'lines', delta: 1 },
        { key: 'hex', delta: 1 },
      ]),
    );
    expect(
      compare({ totals }, { totals: { ...totals, px: 3 } }),
    ).toContainEqual({ key: 'px', delta: -3 });
  });
  it('collects app CSS and app-only exception counts deterministically', () => {
    const result = collect(process.cwd());
    expect(result.totals.lines).toBeGreaterThan(0);
    expect(result.totals.eslintExceptions).toBe(0);
    expect(result.totals.stylelintExceptions).toBe(0);
    expect(collect(process.cwd())).toEqual(result);
  });
});
