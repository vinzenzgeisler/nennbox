import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps the result count outside the bordered rows while retaining live status', () => {
  const component = readFileSync(
    new URL('./SettingsOverview.tsx', import.meta.url),
    'utf8',
  );
  const styles = readFileSync(
    new URL('./settings-overview.css', import.meta.url),
    'utf8',
  );
  expect(
    component.indexOf('role="status" className="nb-settings-results-count"'),
  ).toBeLessThan(component.indexOf('<div className="nb-settings-rows">'));
  expect(styles).toContain('.nb-settings-results-count {');
  expect(styles).toContain('color: var(--nb-fg-muted);');
});

it('tightens the desktop breadcrumb without changing touch layouts', () => {
  const styles = readFileSync(
    new URL('../shell/shell.css', import.meta.url),
    'utf8',
  );
  expect(styles).toContain('@media (width > 860px) {');
  expect(styles).toContain(
    '.nb-shell-event-breadcrumb.nb-app-breadcrumb .nb-field select {',
  );
  expect(styles).toContain('padding-right: 12px;');
});
