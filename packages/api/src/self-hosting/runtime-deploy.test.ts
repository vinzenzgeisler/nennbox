import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const temporary: string[] = [];
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'nennbox-runtime-'));
  temporary.push(dir);
  const secrets = join(dir, 'secrets');
  mkdirSync(secrets);
  writeFileSync(join(secrets, 'SETUP_TOKEN'), 'test-token');
  const stub = join(dir, 'pg.mjs');
  writeFileSync(
    stub,
    `export default { Client: class {
    async connect() { if (process.env.STUB_DB_FAIL) throw new Error('unavailable'); }
    async query(sql) {
      if (sql !== 'select exists(select 1 from organization_membership) as completed') throw new Error('unexpected query');
      return { rows: [{ completed: process.env.STUB_SETUP_COMPLETE === 'yes' }] };
    }
    async end() {}
  } };`,
  );
  const loader = join(dir, 'loader.mjs');
  writeFileSync(
    loader,
    `import { registerHooks } from 'node:module';
    registerHooks({ resolve(specifier, context, next) {
      return specifier === 'pg' ? { url: ${JSON.stringify(new URL('file://' + stub).href)}, shortCircuit: true } : next(specifier, context);
    } });`,
  );
  const run = (extra: Record<string, string> = {}) =>
    spawnSync(
      process.execPath,
      ['--import', loader, 'deploy/nennbox-cli.mjs', 'setup-link'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          NENNBOX_DATA_DIR: dir,
          DATABASE_URL: 'postgres://stub',
          SETUP_TOKEN: '',
          NENNBOX_DOMAIN: 'club.test',
          CANONICAL_BASE_URL: '',
          ...extra,
        },
      },
    );
  return { dir, secrets, run };
}
afterEach(() => {
  for (const dir of temporary.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe('operator CLI setup lifecycle (stub database only)', () => {
  it('prints the token only when setup is verifiably open', () => {
    const f = fixture();
    const result = f.run();
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(
      'https://club.test/setup#token=test-token',
    );
    expect(existsSync(join(f.secrets, 'SETUP_TOKEN'))).toBe(true);
  });
  it('deletes stale persisted tokens and refuses environment tokens after setup', () => {
    const f = fixture();
    const result = f.run({
      STUB_SETUP_COMPLETE: 'yes',
      SETUP_TOKEN: 'stale-env-token',
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('already complete');
    expect(result.stderr).not.toContain('stale-env-token');
    expect(existsSync(join(f.secrets, 'SETUP_TOKEN'))).toBe(false);
  });
  it('fails closed without disclosing or removing tokens when the database is unavailable', () => {
    const f = fixture();
    const result = f.run({ STUB_DB_FAIL: 'yes' });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(readFileSync(join(f.secrets, 'SETUP_TOKEN'), 'utf8')).toBe(
      'test-token',
    );
  });
});

describe('entrypoint database URL', () => {
  it('encodes environment-supplied password characters without changing the secret', () => {
    const f = fixture();
    const password = 'abc:@/?#% space-ä';
    const result = spawnSync(
      'sh',
      [
        'deploy/entrypoint.sh',
        process.execPath,
        '-e',
        'process.stdout.write(JSON.stringify([process.env.DATABASE_URL, process.env.POSTGRES_PASSWORD]))',
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          NENNBOX_DATA_DIR: f.dir,
          DATABASE_URL: '',
          POSTGRES_PASSWORD: password,
        },
      },
    );
    expect(result.status).toBe(0);
    const [url, original] = JSON.parse(result.stdout);
    expect(url).toBe(
      `postgres://nennbox:${encodeURIComponent(password)}@postgres:5432/nennbox`,
    );
    expect(original).toBe(password);
  });
  it('preserves an explicitly supplied DATABASE_URL', () => {
    const f = fixture();
    const result = spawnSync(
      'sh',
      [
        'deploy/entrypoint.sh',
        process.execPath,
        '-e',
        'process.stdout.write(process.env.DATABASE_URL)',
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          NENNBOX_DATA_DIR: f.dir,
          DATABASE_URL: 'postgres://custom/db',
          POSTGRES_PASSWORD: 'ignored',
        },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('postgres://custom/db');
  });
});
