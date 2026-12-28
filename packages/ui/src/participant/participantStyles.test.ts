import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const source = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8');

it('reuses borderless registration sections inside participant cards', () => {
  const css = source('./participant-content.css');
  const section = css
    .split('.nb-participant .nb-form-section.is-registration {')[1]
    ?.split('}')[0];
  expect(section).toContain('border: 0');
  expect(section).toContain('padding: 0');
  expect(css).toContain(
    '.nb-participant .nb-form-section.is-registration > legend',
  );
});

it('keeps menu B dimensions and responsive gutters in UI-owned tokens', () => {
  const tokens = source('./tokens.css');
  expect(tokens).toContain('--participant-header-height: 88px');
  expect(tokens).toContain('--participant-tabs-height: 72px');
  expect(tokens).toContain('--participant-mobile-header-height: 68px');
  expect(tokens).toContain('--participant-content-max: 1024px');
  expect(tokens).toContain('--participant-gutter: 24px');
  expect(tokens).toContain('var(--font-plex)');
  const css = source('./participant.css');
  expect(css).toContain('width: calc(100% - var(--participant-gutter) * 2)');
  expect(css.split('@media (width <= 700px)')[1]).toContain(
    '.nb-participant-tabs {',
  );
  expect(css.split('@media (width <= 700px)')[1]).toContain('display: none');
  expect(css).toContain("[aria-current='page']");
});

it('keeps mobile-only navigation hidden on desktop and visible on mobile', () => {
  const [desktop, mobile] = source('./participant-content.css').split(
    '@media (width <= 700px)',
  );
  expect(
    desktop?.split('.nb-participant-links.is-mobile-only {')[1]?.split('}')[0],
  ).toContain('display: none');
  expect(
    mobile?.split('.nb-participant-links.is-mobile-only {')[1]?.split('}')[0],
  ).toContain('display: block');
  expect(desktop).not.toContain('text-transform: uppercase');
  expect(mobile).not.toContain('text-transform: uppercase');
});
