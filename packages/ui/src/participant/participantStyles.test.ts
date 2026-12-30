import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const source = (file: string) =>
  readFileSync(new URL(file, import.meta.url), 'utf8');

it('gives existing uploads participant-sized targets and the real club accent', () => {
  const css = source('./participant-upload.css');
  expect(css).toContain('--ak: var(--participant-primary)');
  expect(css).toContain('min-height: var(--target-min)');
  expect(css).toContain('font: var(--participant-nav)');
  expect(source('./participant.css')).toContain(
    "@import url('./participant-upload.css')",
  );
});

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

it('limits camera upload to phones and uses sentence-case participant dialog actions', () => {
  const [desktop, phone] = source('./participant-upload.css').split(
    '@media (width <= 700px)',
  );
  expect(desktop?.split('.nb-reg-camera-action {')[1]?.split('}')[0]).toContain(
    'display: none',
  );
  expect(phone?.split('.nb-reg-camera-action {')[1]?.split('}')[0]).toContain(
    'display: inline-flex',
  );
  const dialog = source('./participant-dialog.css');
  expect(dialog).toContain('background: var(--registration-panel)');
  expect(dialog).toContain('background: var(--participant-dialog-backdrop)');
  expect(dialog.split('.nb-participant-dialog .nb-button {')[1]).toContain(
    'text-transform: none',
  );
  expect(dialog.split('.nb-participant-dialog .nb-button {')[1]).toContain(
    'min-height: var(--target-min)',
  );
});

it('shares one shell width and cancels vertical card spacing inside the grid', () => {
  const shell = source('./participant.css');
  expect(
    shell.match(/max-width: var\(--participant-content-max\)/g),
  ).toHaveLength(1);
  expect(shell).not.toContain('--participant-header-max');
  const cards = source('./participant-content.css');
  expect(
    cards.split('.nb-participant-card-grid {')[1]?.split('}')[0],
  ).toContain('align-items: stretch');
  expect(
    cards
      .split('.nb-participant-card-grid > .nb-participant-card {')[1]
      ?.split('}')[0],
  ).toContain('margin-top: 0');
});

it('keeps header and tabs in one sticky bar with the page as the only scroller', () => {
  const css = source('./participant.css');
  const bar = css.split('.nb-participant-bar {')[1]?.split('}')[0];
  expect(bar).toContain('position: sticky');
  expect(bar).toContain('top: 0');
  expect(bar).toContain('z-index: var(--layer-shell)');
  const root = css.split('html:has(.nb-participant) {')[1]?.split('}')[0];
  expect(root).toContain('overscroll-behavior: none');
  expect(root).toContain('scroll-padding-top: var(--participant-bar-height)');
  expect(css).toContain('env(safe-area-inset-bottom, 0px)');
  expect(source('./tokens.css')).toContain('--participant-bar-height');
});
