import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (path: string) =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8');
describe('review release gates', () => {
  it('only triggers push CI on main', () => {
    expect(
      read('.github/workflows/ci.yml').match(/branches: \[([^\]]+)\]/)?.[1],
    ).toBe('main');
  });
  it('documents the registered migration and its actual parent', () => {
    const journal = JSON.parse(
      read('packages/adapter-postgres/migrations/meta/_journal.json'),
    );
    expect(
      journal.entries.some(
        (e: { tag: string; idx: number }) =>
          e.idx === 58 && e.tag === '0058_waitlist_start_fee',
      ),
    ).toBe(true);
    const parent = JSON.parse(
      read('packages/adapter-postgres/migrations/meta/0057_snapshot.json'),
    );
    const snapshot = JSON.parse(
      read('packages/adapter-postgres/migrations/meta/0058_snapshot.json'),
    );
    expect(snapshot.prevId).toBe(parent.id);
    const doc = read('docs/architecture/waitlist-start-fees.md');
    expect(doc).toContain('0058 is registered');
    expect(doc).toContain(parent.id);
    expect(doc).not.toContain('not registered');
    expect(doc).not.toContain('remain unexecuted');
  });
});
