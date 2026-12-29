import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// jsdom has no layout engine; this guards the CSS contract of the bottom bar without a browser.
const src = new URL('..', import.meta.url).pathname;
const appSrc = new URL('../../../app/src', import.meta.url).pathname;
const css = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return css(path);
    return name.endsWith('.css') ? [path] : [];
  });
const tokens = readFileSync(join(src, 'tokens.css'), 'utf8');
const token = (name: string) =>
  Number(new RegExp(`--${name}:\\s*(\\d+)\\s*;`).exec(tokens)?.[1]);
const layer = (value: string) => {
  const name = /^var\(--(layer-[\w-]+)\)$/.exec(value)?.[1];
  return name ? token(name) : Number(value);
};
const zIndexes = [...css(src), ...css(appSrc)].flatMap((file) =>
  [
    ...readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(/([^{}]+)\{[^{}]*?z-index:\s*([^;]+);/g),
  ].map((match) => ({
    selector: match[1]!.trim(),
    value: layer(match[2]!.trim()),
    raw: match[2]!.trim(),
    file,
  })),
);
const read = (path: string) => readFileSync(join(src, path), 'utf8');

it('defines one ordered layer scale: content < sheet < bottom bar < float < dropdown < popover < dialog < toast', () => {
  const order = [
    'layer-sheet',
    'layer-bottom-nav',
    'layer-float',
    'layer-dropdown',
    'layer-popover',
    'layer-modal',
    'layer-toast',
  ].map(token);
  expect(order.every(Number.isFinite)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(new Set(order).size).toBe(order.length);
});

it('keeps plain numeric z-indexes (sticky heads, resize handles) below every overlay layer', () => {
  const plain = zIndexes.filter((entry) => /^\d+$/.test(entry.raw));
  expect(plain.length).toBeGreaterThan(0);
  for (const entry of plain)
    expect(entry.value, entry.selector).toBeLessThan(token('layer-sheet'));
});

it('keeps every in-content layer below the fixed bottom bar', () => {
  const bar = token('layer-bottom-nav');
  const bottomBar = zIndexes.find((entry) =>
    entry.selector.includes('.nb-admin-mobile-nav'),
  );
  expect(bottomBar?.value).toBe(bar);
  const above = [
    ...new Set(
      zIndexes
        .filter((entry) => entry.value >= bar)
        .flatMap((entry) =>
          entry.selector.split(',').map((item) => item.trim()),
        ),
    ),
  ].sort();
  // Only the bar itself, floating feedback, popovers and dialogs may reach the bar's layer or above.
  expect(above).toEqual([
    '.nb-admin-mobile-nav',
    '.nb-admin-workspace[data-compact] .nb-float-nav',
    '.nb-command-overlay',
    '.nb-entry-status-options',
    '.nb-menu-disclosure',
    // The avatar-anchored profile dropdown uses the established popover layer.
    '.nb-profile-menu',
    '.nb-selection',
    '.nb-toast',
  ]);
});

it('reserves the bar height plus the safe area below the content and the preview sheet', () => {
  expect(tokens).toMatch(
    /--mobile-nav-clearance:\s*calc\(\s*var\(--mobile-nav-height\)\s*\+\s*env\(safe-area-inset-bottom/,
  );
  expect(read('workspace/admin-workspace.css')).toMatch(
    /padding-bottom:\s*var\(--mobile-nav-clearance\)/,
  );
  expect(read('workspace/workspace-split.css')).toMatch(
    /inset:\s*0 0 var\(--mobile-nav-clearance\)/,
  );
  expect(read('detail/detail-layout.css')).toMatch(
    /bottom:\s*var\(--mobile-nav-clearance\)/,
  );
  expect(read('workspace/admin-navigation.css')).toMatch(
    /min-height:\s*var\(--mobile-nav-height\)/,
  );
});

it('lifts floating feedback above the bottom bar on phones', () => {
  const workspace = read('workspace/admin-workspace.css');
  expect(workspace).toMatch(
    /\.nb-admin-workspace \.nb-selection[\s\S]*bottom:\s*calc\(var\(--mobile-nav-clearance\)/,
  );
});

it('pins the admin navigation to the viewport on desktop and leaves the phone layout alone', () => {
  const nav = read('workspace/admin-navigation.css').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const desktop =
    /@media \(width > 860px\) \{\s*\.nb-admin-nav \{([^}]*)\}/.exec(nav)?.[1];
  expect(desktop).toMatch(/position:\s*sticky/);
  expect(desktop).toMatch(/top:\s*0\b/);
  expect(desktop).toMatch(/align-self:\s*start/);
  expect(desktop).toMatch(/height:\s*100vh;\s*height:\s*100dvh/);
  expect(desktop).toMatch(/min-height:\s*0/);
  expect(desktop).toMatch(/overflow-y:\s*auto/);
  // The base rule must not carry the sticky/viewport sizing, so phones keep the static top bar.
  const base = /\.nb-admin-nav \{([^}]*)\}/.exec(nav)?.[1];
  expect(base).not.toMatch(/position:\s*sticky|100dvh|100vh/);
});
