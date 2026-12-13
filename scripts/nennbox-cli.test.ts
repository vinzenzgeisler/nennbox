import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nb-bk268-cli-'));
  cpSync(resolve('deploy/nennbox-cli.mjs'), join(dir, 'cli.mjs'));
  mkdirSync(join(dir, 'secrets'));
  writeFileSync(join(dir, 'secrets/POSTGRES_PASSWORD'), 'generated@password');
  writeFileSync(join(dir, 'secrets/SETUP_TOKEN'), 'initial-token');
  mkdirSync(join(dir, 'node_modules/pg'), { recursive: true });
  writeFileSync(
    join(dir, 'node_modules/pg/package.json'),
    JSON.stringify({ type: 'module', exports: './index.js' }),
  );
  writeFileSync(
    join(dir, 'node_modules/pg/index.js'),
    `
    export default { Client: class {
      constructor(options) {
        if (options.connectionString !== process.env.EXPECTED_URL)
          throw new Error('wrong database URL');
      }
      async connect() {}
      async query() { return { rows: [{ completed: false }] }; }
      async end() {}
    }};
  `,
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it.each([
  [{}, 'postgres://nennbox:generated%40password@postgres:5432/nennbox'],
  [
    { POSTGRES_PASSWORD: 'env:password' },
    'postgres://nennbox:env%3Apassword@postgres:5432/nennbox',
  ],
  [{ DATABASE_URL: 'postgres://custom/db' }, 'postgres://custom/db'],
])(
  'resolves setup-link DB credentials without entrypoint: %j',
  (credentials, url) => {
    const result = spawnSync(
      process.execPath,
      [join(dir, 'cli.mjs'), 'setup-link'],
      {
        env: {
          NENNBOX_DATA_DIR: dir,
          NENNBOX_DOMAIN: 'club.example.org',
          EXPECTED_URL: url,
          ...credentials,
        },
        encoding: 'utf8',
      },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe(
      'https://club.example.org/setup#token=initial-token',
    );
  },
);
