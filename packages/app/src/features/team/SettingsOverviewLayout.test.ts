import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps the result count outside the bordered rows while retaining live status', () => {
  const component = readFileSync(
    new URL('./SettingsOverview.tsx', import.meta.url),
    'utf8',
  );
  const styles = readFileSync(
    new URL(
      '../../../../ui/src/app-primitives/app-settings.css',
      import.meta.url,
    ),
    'utf8',
  );
  const count = component.indexOf(
    'role="status" className="nb-app-settings-results-count"',
  );
  const list = component.indexOf('<AppSettingsList>');
  expect(count).toBeGreaterThanOrEqual(0);
  expect(list).toBeGreaterThan(count);
  expect(component.slice(count, list)).toContain('</p>');
  expect(styles).toContain('.nb-app-settings-results-count {');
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
