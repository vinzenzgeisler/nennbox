import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
vi.mock('node:child_process', () => ({ execFileSync: vi.fn(() => '') }));
import { countCss, compare, collect, run } from './css-ratchet.mjs';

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

const fixtures = [];
afterEach(() => {
  for (const dir of fixtures.splice(0))
    rmSync(dir, { recursive: true, force: true });
  vi.mocked(execFileSync).mockReset().mockReturnValue('');
  vi.restoreAllMocks();
});
function fixture(css = '') {
  const root = mkdtempSync(resolve(process.cwd(), '.css-ratchet-test-'));
  fixtures.push(root);
  mkdirSync(resolve(root, 'packages/app/src'), { recursive: true });
  mkdirSync(resolve(root, 'scripts'));
  for (const list of ['max-lines', 'native-control', 'stylelint'])
    writeFileSync(resolve(root, 'scripts/' + list + '-exceptions.json'), '[]');
  writeFileSync(resolve(root, 'packages/app/src/test.css'), css);
  const baseline = collect(root);
  const path = resolve(root, 'scripts/css-ratchet.baseline.json');
  writeFileSync(path, JSON.stringify(baseline));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  return { root, baseline, path };
}
it('rejects increases, reports file deltas and never updates upward', () => {
  const { root, path } = fixture();
  const before = readFileSync(path, 'utf8');
  writeFileSync(
    resolve(root, 'packages/app/src/test.css'),
    'a { color: #abc; }',
  );
  expect(() => run(root, ['--update'])).toThrow('Werte dürfen nur sinken');
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('test.css: lines +1, hex +1'),
  );
  expect(readFileSync(path, 'utf8')).toBe(before);
});
it('warns without blocking reductions and updates the snapshot on demand', () => {
  const { root, path } = fixture('a { color: #abc; }');
  writeFileSync(resolve(root, 'packages/app/src/test.css'), '');
  expect(() => run(root, [])).not.toThrow();
  expect(console.log).toHaveBeenCalledWith(
    'Baseline senken: npm run check:css-ratchet -- --update',
  );
  run(root, ['--update']);
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(collect(root));
});
it('rejects manually raised ceilings against main', () => {
  const { root, baseline } = fixture('a {}');
  vi.mocked(execFileSync).mockImplementation((_, args) =>
    args[0] === 'ls-tree'
      ? 'scripts/css-ratchet.baseline.json'
      : JSON.stringify({
          ...baseline,
          totals: { ...baseline.totals, lines: 0 },
        }),
  );
  expect(() => run(root, [])).toThrow('Baseline darf');
});
it('counts each app exception only once per gate and excludes other packages', () => {
  const { root } = fixture();
  for (const list of ['max-lines', 'native-control', 'stylelint'])
    writeFileSync(
      resolve(root, 'scripts/' + list + '-exceptions.json'),
      JSON.stringify([
        'packages/app/src/a.tsx',
        'packages/app/src/a.tsx',
        'packages/worker/src/mail.ts',
      ]),
    );
  expect(collect(root).totals).toMatchObject({
    eslintExceptions: 1,
    stylelintExceptions: 1,
  });
});
